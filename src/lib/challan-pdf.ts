import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFImage, type PDFPage } from "pdf-lib";
import { LOGO_JPG } from "@/lib/brand-images";
import { COMPANY } from "@/lib/company";
import { fmtDate } from "@/lib/format";
import { jobNo } from "@/lib/jobs";
import { sumMeters } from "@/lib/validation";

// A job's delivery challan as an A4 PDF, laid out like the printed pad: the business at the top, then the
// jobber, job number and date, then one box per fabric (design + part) listing every lump.
// One challan per page (long ones run on); a job with several fabric entries gets one challan each.
// printed: for the pre-printed letterhead pad. Our header is left out and the top 4 inches of every page
// stay blank for the pad's own; print it at actual size (100%), not "fit to page".
// ponytail: standard Helvetica only covers Latin text; other scripts print as "?". Embed a Unicode font if names need them.

export type ChallanJob = {
  no: number;
  pieces: number | null;
  dueDate: Date | null;
  notes: string | null;
  catalog: string;
  jobber: { name: string; ownerName: string | null; address: string | null; mobile1: string; mobile2: string | null; gstNo: string | null };
  challans: {
    no: number;
    date: Date;
    fabricDetail: string | null;
    remarks: string | null;
    createdBy: string;
    /** Lumps in meters, as stored ("131.5"). */
    lines: { design: string; part: string; partSort: number; lumps: string[] }[];
  }[];
};

export async function challanPdf(job: ChallanJob, { printed = false } = {}): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(`Challan ${jobNo(job.no)}`);
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const catalog = job.catalog;
  const j = job.jobber;
  let logo: PDFImage | undefined; // embedded once, on first use

  for (const c of job.challans) {
    const d = new Doc(pdf, font, bold, jobNo(job.no), printed ? H - PRINTED_TOP : H - M);
    const lines = [...c.lines]
      .sort((a, b) => a.design.localeCompare(b.design) || a.partSort - b.partSort)
      .map((l) => ({ title: `${l.design} ${l.part}`, lumps: l.lumps, total: sumMeters(l.lumps) }));
    const all = lines.flatMap((l) => l.lumps);

    if (!printed) letterhead(d, (logo ??= await pdf.embedJpg(Buffer.from(LOGO_JPG, "base64"))));

    // Title band.
    d.page.drawRectangle({ x: M, y: d.y - 20, width: W - 2 * M, height: 20, color: ACCENT });
    const title = "JOB WORK DELIVERY CHALLAN";
    d.text(title, (W - d.width(title, 10.5, true)) / 2, d.y - 14, 10.5, true, WHITE);
    d.y -= 28;

    // Who it goes to (left) and the challan's numbers (right), in one box.
    const half = (W - 2 * M) / 2;
    const left: Line[] = [
      { t: "JOBBER (NAME)", size: 7, color: GREY, bold: true, after: 4 },
      { t: j.name, size: 12, bold: true },
      ...(j.ownerName ? [{ t: j.ownerName, size: 9 }] : []),
      ...d.wrap(j.address ?? "", half - 24, 9).map((t) => ({ t, size: 9, color: GREY })),
      { t: `Mobile: ${[j.mobile1, j.mobile2].filter(Boolean).join(", ")}`, size: 9 },
      ...(j.gstNo ? [{ t: `GSTIN: ${j.gstNo}`, size: 9 }] : []),
    ];
    // The job number is the challan's number.
    const facts: [string, string, boolean?][] = [
      ["Job No.", jobNo(job.no), true],
      ["Date", fmtDate(c.date)],
      ["Catalogue", catalog],
      ...(c.fabricDetail ? ([["Fabric", c.fabricDetail]] as [string, string][]) : []),
      ...(job.pieces ? ([["Pieces to make", job.pieces.toLocaleString("en-IN")]] as [string, string][]) : []),
      ...(job.dueDate ? ([["Due date", fmtDate(job.dueDate)]] as [string, string][]) : []),
    ];
    const valX = M + half + 96;
    const right = facts.map(([k, v, big]) => ({ k, v: d.wrap(v, W - M - 12 - valX, big ? 12 : 9.5), big }));
    const leftH = left.reduce((h, l) => h + l.size + 4 + (l.after ?? 0), 0);
    const rightH = right.reduce((h, r) => h + r.v.length * (r.big ? 15 : 12.5), 0);
    const boxH = Math.max(leftH, rightH) + 14;
    d.page.drawRectangle({ x: M, y: d.y - boxH, width: W - 2 * M, height: boxH, borderColor: LINE, borderWidth: 0.8 });
    d.page.drawLine({ start: { x: M + half, y: d.y }, end: { x: M + half, y: d.y - boxH }, thickness: 0.8, color: LINE });
    let ly = d.y - 14;
    for (const l of left) {
      d.text(l.t, M + 12, ly, l.size, l.bold, l.color);
      ly -= l.size + 4 + (l.after ?? 0);
    }
    let ry = d.y - 16;
    for (const r of right) {
      d.text(r.k, M + half + 12, ry, 8.5, false, GREY);
      r.v.forEach((t, i) => d.text(t, valX, ry - i * (r.big ? 15 : 12.5), r.big ? 12 : 9.5, true, r.big ? ACCENT : INK));
      ry -= r.v.length * (r.big ? 15 : 12.5);
    }
    d.y -= boxH + 16;

    // Fabric: one box per design + part, every lump numbered.
    d.text("Fabric given", M, d.y, 10.5, true);
    d.text("(lumps in meters)", M + d.width("Fabric given", 10.5, true) + 6, d.y, 8.5, false, GREY);
    d.y -= 9;
    // Two fabrics to a row, four lumps across each: 15-20 lumps take five rows, so a usual job fits one
    // page. A long fabric (over 40 lumps) takes the full width, eight across. More pages only when needed.
    const rows: (typeof lines)[] = [];
    for (const l of lines) {
      const last = rows.at(-1);
      if (l.lumps.length > BIG) rows.push([l]);
      else if (last?.length === 1 && last[0].lumps.length <= BIG) last.push(l);
      else rows.push([l]);
    }
    for (const row of rows) {
      const full = row[0].lumps.length > BIG;
      const per = full ? 8 : 4;
      const bw = full ? W - 2 * M : (W - 2 * M - GAP) / 2;
      const h = Math.max(...row.map((l) => blockHeight(l.lumps.length, per)));
      d.ensure(h + GAP);
      row.forEach((l, k) => fabricBlock(d, M + k * (bw + GAP), d.y, bw, h, l, per));
      d.y -= h + GAP;
    }

    // Totals.
    d.ensure(30);
    d.page.drawRectangle({ x: M, y: d.y - 24, width: W - 2 * M, height: 24, color: HEAD_BG, borderColor: LINE, borderWidth: 0.8 });
    const totals = [
      ["Fabrics", String(lines.length)],
      ["Total lumps", String(all.length)],
      ["Total meters", `${sumMeters(all)} m`],
    ];
    totals.forEach(([k, v], i) => {
      const x = M + 12 + i * ((W - 2 * M) / 3);
      d.text(k, x, d.y - 16, 9, false, GREY);
      d.text(v, x + d.width(k, 9) + 8, d.y - 16, 10.5, true);
    });
    d.y -= 32;

    const remarks = c.remarks || job.notes;
    if (remarks) {
      for (const [i, t] of d.wrap(remarks, W - 2 * M - 60, 9.5).entries()) {
        d.ensure(14);
        if (i === 0) d.text("Remarks", M, d.y, 9, true, GREY);
        d.text(t, M + 60, d.y, 9.5);
        d.y -= 13;
      }
    }

    // Signatures at the foot of the last page.
    d.ensure(62);
    const sy = BOTTOM + 26;
    d.text(`For ${COMPANY.name}`, W - M - d.width(`For ${COMPANY.name}`, 10, true), sy + 26, 10, true);
    d.page.drawLine({ start: { x: M, y: sy }, end: { x: M + 170, y: sy }, thickness: 0.8, color: INK });
    d.page.drawLine({ start: { x: W - M - 170, y: sy }, end: { x: W - M, y: sy }, thickness: 0.8, color: INK });
    d.text("Receiver's signature", M, sy - 13, 9.5, true);
    d.text(j.name, M, sy - 25, 9, false, GREY);
    const auth = "Authorised signatory";
    d.text(auth, W - M - d.width(auth, 9.5, true), sy - 13, 9.5, true);
    const by = `Issued by ${c.createdBy}`;
    d.text(by, W - M - d.width(by, 9), sy - 25, 9, false, GREY);
    d.finish();
  }

  return pdf.save();
}

const W = 595.28; // A4 in points
const H = 841.89;
const M = 36;
const BOTTOM = M + 18; // room below for the page footer
const PRINTED_TOP = 4 * 72 + 6; // the letterhead pad's own header: 4 inches, plus a hair of clearance
const GAP = 10;
const INK = rgb(0.06, 0.09, 0.16);
const GREY = rgb(0.36, 0.4, 0.47);
const LINE = rgb(0.8, 0.83, 0.87);
const HEAD_BG = rgb(0.97, 0.96, 0.97);
const ACCENT = rgb(0.165, 0.192, 0.4); // the logo's navy
const WHITE = rgb(1, 1, 1);
/** after: extra space below the line. */
type Line = { t: string; size: number; bold?: boolean; color?: ReturnType<typeof rgb>; after?: number };

/** The business: name, address and contacts on the left, GST on the right, a navy rule under it. */
function letterhead(d: Doc, logo: PDFImage) {
  const top = H - M;
  // The logo on the left (0.8 inch tall), the business beside it.
  const lh = 58;
  const lw = (lh * logo.width) / logo.height;
  d.page.drawImage(logo, { x: M, y: top - lh + 2, width: lw, height: lh });
  const x = M + lw + 12;
  d.text(COMPANY.name, x, top - 19, 19, true, ACCENT);
  d.text(COMPANY.address.join(" "), x, top - 34, 9, false, GREY);
  const contacts = COMPANY.contacts.map((c) => `${c.name}: ${c.phone}`).join("    ");
  d.text(contacts, x, top - 47, 9, true);
  const gst = `GSTIN: ${COMPANY.gstNo}`;
  d.text(gst, W - M - d.width(gst, 9.5, true), top - 10, 9.5, true, ACCENT);
  const ruleY = top - lh - 4;
  d.page.drawLine({ start: { x: M, y: ruleY }, end: { x: W - M, y: ruleY }, thickness: 2, color: ACCENT });
  d.y = ruleY - 9;
}

// A fabric box: header (design part · count), lumps down `per` columns, total at the foot.
const ROW = 13.5;
const BIG = 40;
const HEAD = 20;
const FOOT = 20;
const blockHeight = (lumps: number, per: number) => HEAD + 6 + Math.ceil(lumps / per) * ROW + 4 + FOOT;

function fabricBlock(d: Doc, x: number, y: number, w: number, h: number, l: { title: string; lumps: string[]; total: string }, per: number) {
  d.page.drawRectangle({ x, y: y - h, width: w, height: h, borderColor: LINE, borderWidth: 0.8 });
  d.page.drawRectangle({ x, y: y - HEAD, width: w, height: HEAD, color: HEAD_BG, borderColor: LINE, borderWidth: 0.8 });
  const count = `${l.lumps.length} ${l.lumps.length === 1 ? "lump" : "lumps"}`;
  d.text(d.fit(l.title, w - 22 - d.width(count, 8.5), 10, true), x + 8, y - 14, 10, true);
  d.text(count, x + w - 8 - d.width(count, 8.5), y - 14, 8.5, false, GREY);
  // Down the columns, like the paper pad: 1-5 in the first, 6-10 in the next, ...
  const cw = (w - 16) / per;
  const rows = Math.ceil(l.lumps.length / per);
  for (let k = 1; k < per && k * rows < l.lumps.length; k++) {
    const lx = x + 8 + k * cw - 4;
    d.page.drawLine({ start: { x: lx, y: y - HEAD - 3 }, end: { x: lx, y: y - h + FOOT + 3 }, thickness: 0.5, color: LINE });
  }
  l.lumps.forEach((m, i) => {
    const cx = x + 8 + Math.floor(i / rows) * cw;
    const cy = y - HEAD - 6 - (i % rows) * ROW - 9;
    d.text(`${i + 1}.`, cx, cy, 7.5, false, GREY);
    d.text(m, cx + cw - 10 - d.width(m, 9.5), cy, 9.5);
  });
  d.page.drawLine({ start: { x, y: y - h + FOOT }, end: { x: x + w, y: y - h + FOOT }, thickness: 0.8, color: LINE });
  d.text("Total", x + 8, y - h + 7, 9.5, true);
  const t = `${l.total} m`;
  d.text(t, x + w - 8 - d.width(t, 10, true), y - h + 7, 10, true, ACCENT);
}

/** A page cursor with the few drawing helpers the challan needs, adding pages as it runs out of room. */
class Doc {
  page: PDFPage;
  pages: PDFPage[] = [];
  y: number;
  constructor(
    private pdf: PDFDocument,
    private font: PDFFont,
    private bold: PDFFont,
    private label: string,
    /** Where content starts on every page (lower on the pre-printed pad). */
    private top: number,
  ) {
    this.page = this.addPage();
    this.y = top;
  }
  private addPage() {
    const p = this.pdf.addPage([W, H]);
    this.pages.push(p);
    return p;
  }
  /** Standard fonts are Latin-1 only: anything else prints as "?" instead of failing the download. */
  private safe = (t: string) => t.replace(/[^\x20-\x7E\xA0-\xFF]/g, "?");
  width = (t: string, size: number, isBold = false) => (isBold ? this.bold : this.font).widthOfTextAtSize(this.safe(t), size);
  text(t: string, x: number, y: number, size = 10, isBold = false, color = INK) {
    this.page.drawText(this.safe(t), { x, y, size, font: isBold ? this.bold : this.font, color });
  }
  wrap(t: string, max: number, size: number): string[] {
    const out: string[] = [];
    for (const para of t.split(/\r?\n/)) {
      let cur = "";
      for (const word of para.split(/\s+/)) {
        const next = cur ? `${cur} ${word}` : word;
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
  /** Cuts text to fit with "..." rather than spilling over. */
  fit(t: string, max: number, size: number, isBold = false) {
    if (this.width(t, size, isBold) <= max) return t;
    while (t && this.width(`${t}...`, size, isBold) > max) t = t.slice(0, -1);
    return `${t}...`;
  }
  /** Room for `need` more points, or a new page headed with the challan number. */
  ensure(need: number) {
    if (this.y - need >= BOTTOM) return;
    this.page = this.addPage();
    this.text(`${COMPANY.name}  ·  ${this.label} (continued)`, M, this.top - 10, 9.5, true, GREY);
    this.y = this.top - 26;
  }
  /** Page footer on every page of this challan: the note and "Page x of n". */
  finish() {
    const note = "Fabric sent for job work only, not for sale. Return the finished goods quoting this job number.";
    this.pages.forEach((p, i) => {
      p.drawLine({ start: { x: M, y: M + 6 }, end: { x: W - M, y: M + 6 }, thickness: 0.5, color: LINE });
      p.drawText(this.safe(note), { x: M, y: M - 6, size: 7.5, font: this.font, color: GREY });
      const pg = `${this.label}  ·  Page ${i + 1} of ${this.pages.length}`;
      p.drawText(pg, { x: W - M - this.font.widthOfTextAtSize(pg, 7.5), y: M - 6, size: 7.5, font: this.font, color: GREY });
    });
  }
}
