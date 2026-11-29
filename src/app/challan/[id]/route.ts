import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { getUser, jobScope } from "@/lib/auth";
import { db } from "@/lib/db";
import { BRAND } from "@/components/Brand";
import { challanNo, fmtDate } from "@/lib/format";
import { jobNo } from "@/lib/jobs";
import { can } from "@/lib/permissions";
import { sumMeters } from "@/lib/validation";

// The job's delivery challan as an A4 PDF download (one page per challan; long ones run on).
// ponytail: standard Helvetica only covers Latin text; other scripts print as "?". Embed a Unicode font if names need them.
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const me = await getUser();
  if (!me || !can(me.perms, "jobs")) return new Response("Not allowed", { status: 403 });
  const { id } = await params;
  const job = await db.jobWork.findFirst({
    where: { id, deletedAt: null, ...jobScope(me) },
    include: {
      jobber: true,
      catalog: { select: { name: true, volume: true } },
      challans: {
        where: { deletedAt: null },
        orderBy: { no: "asc" },
        include: {
          createdBy: { select: { name: true } },
          lines: {
            include: { design: { select: { colourName: true } }, part: { select: { name: true, sort: true } }, lumps: { orderBy: { seq: "asc" }, select: { meters: true } } },
          },
        },
      },
    },
  });
  if (!job) return new Response("Job not found", { status: 404 });
  if (!job.challans.length) return new Response("No fabric on this job, so there is no challan", { status: 404 });

  const pdf = await PDFDocument.create();
  pdf.setTitle(`Challan ${jobNo(job.no)}`);
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const catalog = job.catalog ? `${job.catalog.name} ${job.catalog.volume ?? ""}`.trim() : "—";
  const j = job.jobber;

  for (const c of job.challans) {
    const lines = [...c.lines].sort((a, b) => a.design.colourName.localeCompare(b.design.colourName) || a.part.sort - b.part.sort);
    const d = new Doc(pdf, font, bold);

    // Header: business on the left, numbers on the right.
    d.text(`${BRAND.name} ${BRAND.accent}`, M, d.y, 18, true);
    d.text("Job work delivery challan", M, d.y - 16, 10, false, GREY);
    const facts: [string, string][] = [
      ["Challan no", challanNo(c.no)],
      ["Job no", jobNo(job.no)],
      ["Date", fmtDate(c.date)],
    ];
    facts.forEach(([k, v], i) => {
      d.text(k, W - M - 170, d.y - i * 14, 9, false, GREY);
      d.text(v, W - M - 90, d.y - i * 14, 10, true);
    });
    d.y -= 48;
    d.rule(1.2);
    d.y -= 18;

    // Jobber and work, side by side.
    const half = (W - 2 * M) / 2;
    const left = [
      ...d.wrap(j.ownerName ?? "", half - 10, 10),
      ...d.wrap(j.address ?? "", half - 10, 10),
      `Mobile: ${[j.mobile1, j.mobile2].filter(Boolean).join(", ")}`,
      ...(j.gstNo ? [`GST no: ${j.gstNo}`] : []),
    ].filter(Boolean);
    const right = [
      `Catalogue: ${catalog}`,
      ...(c.fabricDetail ? [`Fabric: ${c.fabricDetail}`] : []),
      ...(job.pieces ? [`Pieces to make: ${job.pieces.toLocaleString("en-IN")}`] : []),
      ...(job.dueDate ? [`Due: ${fmtDate(job.dueDate)}`] : []),
    ].flatMap((t) => d.wrap(t, half - 10, 10));
    d.text("To (jobber)", M, d.y, 9, false, GREY);
    d.text("Work", M + half, d.y, 9, false, GREY);
    d.y -= 15;
    d.text(j.name, M, d.y, 12, true);
    const top = d.y;
    left.forEach((t, i) => d.text(t, M, top - 15 - i * 13, 10));
    right.forEach((t, i) => d.text(t, M + half, top + 0 - i * 13, 10));
    d.y = Math.min(top - 15 - left.length * 13, top - right.length * 13) - 14;

    // Lines table.
    const all = lines.flatMap((l) => l.lumps.map((x) => x.meters.toString()));
    d.tableHead();
    lines.forEach((l, i) => {
      const m = l.lumps.map((x) => x.meters.toString());
      d.tableRow([String(i + 1), l.design.colourName, l.part.name, m.join(", "), String(m.length), sumMeters(m)]);
    });
    d.tableRow(["", "", "", "Total", String(all.length), `${sumMeters(all)} m`], true);

    const remarks = c.remarks || job.notes;
    if (remarks) {
      d.y -= 14;
      d.wrap(`Remarks: ${remarks}`, W - 2 * M, 10).forEach((t) => {
        d.ensure(14);
        d.text(t, M, d.y, 10);
        d.y -= 13;
      });
    }

    // Signatures at the foot of the last page.
    d.ensure(80);
    const sy = Math.min(d.y - 50, M + 40);
    d.page.drawLine({ start: { x: M, y: sy }, end: { x: M + 180, y: sy }, thickness: 0.8, color: INK });
    d.page.drawLine({ start: { x: W - M - 180, y: sy }, end: { x: W - M, y: sy }, thickness: 0.8, color: INK });
    d.text(`Issued by: ${c.createdBy.name}`, M, sy - 13, 10);
    const recv = `Received by: ${j.name}`;
    d.text(recv, W - M - d.width(recv, 10), sy - 13, 10);
  }

  const name = `${jobNo(job.no)}-challan.pdf`;
  return new Response(new Uint8Array(await pdf.save()), {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="${name}"`, "Cache-Control": "no-store" },
  });
}

const W = 595.28; // A4 in points
const H = 841.89;
const M = 40;
const INK = rgb(0.06, 0.09, 0.16);
const GREY = rgb(0.28, 0.33, 0.41);
const LINE = rgb(0.8, 0.84, 0.88);
const HEAD_BG = rgb(0.97, 0.98, 0.99);
// Table columns: #, design, part, lumps (wraps), count, meters.
const COLS = [{ w: 24 }, { w: 96 }, { w: 72 }, { w: 0 }, { w: 44, right: true }, { w: 66, right: true }] as { w: number; right?: boolean }[];
COLS[3].w = W - 2 * M - COLS.reduce((s, c) => s + c.w, 0);
const HEADS = ["#", "Design colour", "Part", "Lumps (m)", "Lumps", "Meters"];

/** A page cursor with the few drawing helpers the challan needs, adding pages as it runs out of room. */
class Doc {
  page: PDFPage;
  y = H - M;
  constructor(
    private pdf: PDFDocument,
    private font: PDFFont,
    private bold: PDFFont,
  ) {
    this.page = pdf.addPage([W, H]);
  }
  /** Standard fonts are Latin-1 only: anything else prints as "?" instead of failing the download. */
  private safe = (t: string) => t.replace(/[^\x20-\x7E -ÿ]/g, "?");
  width = (t: string, size: number, isBold = false) => (isBold ? this.bold : this.font).widthOfTextAtSize(this.safe(t), size);
  text(t: string, x: number, y: number, size = 10, isBold = false, color = INK) {
    this.page.drawText(this.safe(t), { x, y, size, font: isBold ? this.bold : this.font, color });
  }
  wrap(t: string, max: number, size: number): string[] {
    const out: string[] = [];
    for (const para of t.split(/\r?\n/)) {
      let cur = "";
      for (const word of para.split(/(?<=,)\s*|\s+/)) {
        const next = cur ? `${cur}${cur.endsWith(",") ? " " : " "}${word}` : word;
        if (this.width(next, size) <= max || !cur) cur = next;
        else {
          out.push(cur);
          cur = word;
        }
      }
      if (cur) out.push(cur);
    }
    return out;
  }
  rule(thickness = 0.6) {
    this.page.drawLine({ start: { x: M, y: this.y }, end: { x: W - M, y: this.y }, thickness, color: INK });
  }
  /** Room for `need` more points, or a new page (with the table header again if a table is running). */
  ensure(need: number, repeatHead = false) {
    if (this.y - need >= M) return;
    this.page = this.pdf.addPage([W, H]);
    this.y = H - M;
    if (repeatHead) this.tableHead();
  }
  tableHead() {
    this.ensure(22);
    this.page.drawRectangle({ x: M, y: this.y - 20, width: W - 2 * M, height: 20, color: HEAD_BG, borderColor: LINE, borderWidth: 0.6 });
    this.cells(HEADS, this.y - 14, 9, true);
    this.y -= 20;
  }
  tableRow(cells: string[], isBold = false) {
    const wrapped = this.wrap(cells[3], COLS[3].w - 10, 9);
    const h = Math.max(1, wrapped.length) * 12 + 8;
    this.ensure(h, true);
    this.page.drawRectangle({ x: M, y: this.y - h, width: W - 2 * M, height: h, borderColor: LINE, borderWidth: 0.6, color: isBold ? HEAD_BG : undefined });
    this.cells(cells.map((c, i) => (i === 3 ? "" : c)), this.y - 13, 9.5, isBold);
    wrapped.forEach((t, i) => this.text(t, M + COLS[0].w + COLS[1].w + COLS[2].w + 5, this.y - 13 - i * 12, 9, isBold && !!t));
    this.y -= h;
  }
  private cells(values: string[], y: number, size: number, isBold: boolean) {
    let x = M;
    values.forEach((v, i) => {
      const c = COLS[i];
      const t = this.fit(v, c.w - 10, size, isBold);
      this.text(t, c.right ? x + c.w - 5 - this.width(t, size, isBold) : x + 5, y, size, isBold);
      x += c.w;
    });
  }
  /** Cuts text to its column with "…" rather than spilling into the next one. */
  private fit(t: string, max: number, size: number, isBold: boolean) {
    if (this.width(t, size, isBold) <= max) return t;
    while (t && this.width(`${t}...`, size, isBold) > max) t = t.slice(0, -1);
    return `${t}...`;
  }
}
