import {
  PDFDocument,
  StandardFonts,
  concatTransformationMatrix,
  popGraphicsState,
  pushGraphicsState,
  rgb,
  type PDFFont,
  type PDFImage,
  type PDFPage,
} from "pdf-lib";
import { LOGO_JPG } from "@/lib/brand-images";
import { COMPANY } from "@/lib/company";
import { fmtDate } from "@/lib/format";
import { jobNo } from "@/lib/jobs";
import { sumMeters } from "@/lib/validation";

// A job's delivery challan as an A4 PDF, laid out like the printed pad: the business at the top, then the
// jobber, job number and date, then one box per fabric (design + part) listing every lump.
// One challan per page (long ones run on); a job with several fabric entries gets one challan each.
// The body (title band down) prints as large as still fits the challan's fabric on one page, from SCALES; one
// that does not fit even at the smallest runs on to more pages at that size. Letterhead and page footer keep one size.
// The design photos follow the fabric, three to a row, uncropped. Text steps down a size (to the smallest at
// most) if that keeps the photos on one page; otherwise they run on to the next page.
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
  challans: Challan[];
};
type Challan = {
  no: number;
  date: Date;
  fabricDetail: string | null;
  remarks: string | null;
  createdBy: string;
  /** Design photos, JPEG bytes, in order. */
  photos?: Uint8Array[];
  /** Lumps in meters, as stored ("131.5"). */
  lines: { design: string; part: string; partSort: number; lumps: string[] }[];
};

/** Body sizes tried, largest first: the 9.5pt base lump text prints at 12.4pt down to 10.5pt. */
const SCALES = [1.3, 1.2, 1.1];

type Kit = { pdf: PDFDocument; font: PDFFont; bold: PDFFont; logo?: PDFImage };
const embedKit = async (pdf: PDFDocument, logo: boolean): Promise<Kit> => ({
  pdf,
  font: await pdf.embedFont(StandardFonts.Helvetica),
  bold: await pdf.embedFont(StandardFonts.HelveticaBold),
  logo: logo ? await pdf.embedJpg(Buffer.from(LOGO_JPG, "base64")) : undefined,
});

export async function challanPdf(job: ChallanJob, { printed = false } = {}): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(`Challan ${jobNo(job.no)}`);
  const out = await embedKit(pdf, !printed);
  const trial = await embedKit(await PDFDocument.create(), !printed); // trial runs, never saved
  // A file that isn't a JPEG pdf-lib can read is left out rather than failing the challan.
  const embed = async (doc: PDFDocument, photos: Uint8Array[]) =>
    (await Promise.all(photos.map((b) => doc.embedJpg(b).catch(() => null)))).filter((i): i is PDFImage => !!i);
  for (const c of job.challans) {
    const photos = c.photos ?? [];
    const onePage = (images: PDFImage[]) => SCALES.find((s) => drawChallan(trial, job, c, printed, s, images) === 1);
    // Largest size that fits everything on one page; else the size the fabric alone fits at, photos running on.
    const s = (photos.length ? onePage(await embed(trial.pdf, photos)) : undefined) ?? onePage([]) ?? SCALES.at(-1)!;
    drawChallan(out, job, c, printed, s, await embed(pdf, photos));
  }
  return pdf.save();
}

/** Draws one challan with its body scaled by `s`; returns the pages it took. */
function drawChallan(kit: Kit, job: ChallanJob, c: Challan, printed: boolean, s: number, images: PDFImage[]): number {
  const d = new Doc(kit.pdf, kit.font, kit.bold, jobNo(job.no), printed ? H - PRINTED_TOP : H - M, s);
  const j = job.jobber;
  const lines = [...c.lines]
    .sort((a, b) => a.design.localeCompare(b.design) || a.partSort - b.partSort)
    .map((l) => ({ title: `${l.design} ${l.part}`, lumps: l.lumps, total: sumMeters(l.lumps) }));
  const all = lines.flatMap((l) => l.lumps);
  // A lump column: its number and its meters side by side, wider when a lump runs to many digits.
  const lumpW = Math.max(LUMP_W, 23 + Math.max(0, ...all.map((m) => d.width(m, 9.5))));

  const logo = kit.logo;
  if (logo) d.unscaled(() => letterhead(d, logo));
  // Body coordinates from here on: left and right edges, content width.
  const L = d.m;
  const R = d.w - d.m;
  const CW = R - L;

  // Title band.
  d.page.drawRectangle({ x: L, y: d.y - 20, width: CW, height: 20, color: ACCENT });
  const title = "JOB WORK DELIVERY CHALLAN";
  d.text(title, L + (CW - d.width(title, 10.5, true)) / 2, d.y - 14, 10.5, true, WHITE);
  d.y -= 28;

  // Who it goes to (left) and the challan's numbers (right), in one box.
  const half = CW / 2;
  const left: Line[] = [
    { t: "JOBBER (NAME)", size: 7, color: GREY, bold: true, after: 4 },
    ...d.wrap(j.name, half - 24, 12).map((t) => ({ t, size: 12, bold: true })),
    ...(j.ownerName ? [{ t: j.ownerName, size: 9 }] : []),
    ...d.wrap(j.address ?? "", half - 24, 9).map((t) => ({ t, size: 9, color: GREY })),
    { t: `Mobile: ${[j.mobile1, j.mobile2].filter(Boolean).join(", ")}`, size: 9 },
    ...(j.gstNo ? [{ t: `GSTIN: ${j.gstNo}`, size: 9 }] : []),
  ];
  // The job number is the challan's number.
  const facts: [string, string, boolean?][] = [
    ["Job No.", jobNo(job.no), true],
    ["Date", fmtDate(c.date)],
    ["Catalogue", job.catalog],
    ...(c.fabricDetail ? ([["Fabric", c.fabricDetail]] as [string, string][]) : []),
    ...(job.pieces ? ([["Pieces to make", job.pieces.toLocaleString("en-IN")]] as [string, string][]) : []),
    ...(job.dueDate ? ([["Due date", fmtDate(job.dueDate)]] as [string, string][]) : []),
  ];
  const valX = L + half + 12 + Math.max(...facts.map(([k]) => d.width(k, 8.5))) + 10;
  const right = facts.map(([k, v, big]) => ({ k, v: d.wrap(v, R - 12 - valX, big ? 12 : 9.5), big }));
  const leftH = left.reduce((h, l) => h + l.size + 4 + (l.after ?? 0), 0);
  const rightH = right.reduce((h, r) => h + r.v.length * (r.big ? 15 : 12.5), 0);
  const boxH = Math.max(leftH, rightH) + 14;
  d.ensure(boxH);
  d.page.drawRectangle({ x: L, y: d.y - boxH, width: CW, height: boxH, borderColor: LINE, borderWidth: 0.8 });
  d.page.drawLine({ start: { x: L + half, y: d.y }, end: { x: L + half, y: d.y - boxH }, thickness: 0.8, color: LINE });
  let ly = d.y - 14;
  for (const l of left) {
    d.text(l.t, L + 12, ly, l.size, l.bold, l.color);
    ly -= l.size + 4 + (l.after ?? 0);
  }
  let ry = d.y - 16;
  for (const r of right) {
    d.text(r.k, L + half + 12, ry, 8.5, false, GREY);
    r.v.forEach((t, i) => d.text(t, valX, ry - i * (r.big ? 15 : 12.5), r.big ? 12 : 9.5, true, r.big ? ACCENT : INK));
    ry -= r.v.length * (r.big ? 15 : 12.5);
  }
  d.y -= boxH + 16;

  // Fabric: one box per design + part, every lump numbered.
  d.ensure(30);
  d.text("Fabric given", L, d.y, 10.5, true);
  d.text("(lumps in meters)", L + d.width("Fabric given", 10.5, true) + 6, d.y, 8.5, false, GREY);
  d.y -= 9;
  // Two fabrics to a row, as many lump columns across each as fit the print size. A long fabric
  // (over 40 lumps) takes the full width. More pages only when needed.
  const rows: (typeof lines)[] = [];
  for (const l of lines) {
    const last = rows.at(-1);
    if (l.lumps.length > BIG) rows.push([l]);
    else if (last?.length === 1 && last[0].lumps.length <= BIG) last.push(l);
    else rows.push([l]);
  }
  for (const row of rows) {
    const full = row[0].lumps.length > BIG;
    const bw = full ? CW : (CW - GAP) / 2;
    const per = Math.max(1, Math.floor((bw - 16) / lumpW));
    const h = Math.max(...row.map((l) => blockHeight(l.lumps.length, per)));
    d.ensure(h + GAP);
    row.forEach((l, k) => fabricBlock(d, L + k * (bw + GAP), d.y, bw, h, l, per));
    d.y -= h + GAP;
  }

  // Totals, spread across the box: first at the left, last at the right.
  d.ensure(30);
  d.page.drawRectangle({ x: L, y: d.y - 24, width: CW, height: 24, color: HEAD_BG, borderColor: LINE, borderWidth: 0.8 });
  const totals = [
    ["Fabrics", String(lines.length)],
    ["Total lumps", String(all.length)],
    ["Total meters", `${sumMeters(all)} m`],
  ];
  const tw = totals.map(([k, v]) => d.width(k, 9) + 8 + d.width(v, 10.5, true));
  const tgap = (CW - 24 - tw.reduce((a, b) => a + b, 0)) / (totals.length - 1);
  let tx = L + 12;
  totals.forEach(([k, v], i) => {
    d.text(k, tx, d.y - 16, 9, false, GREY);
    d.text(v, tx + d.width(k, 9) + 8, d.y - 16, 10.5, true);
    tx += tw[i] + tgap;
  });
  d.y -= 32;

  const remarks = c.remarks || job.notes;
  if (remarks) {
    for (const [i, t] of d.wrap(remarks, CW - 60, 9.5).entries()) {
      d.ensure(14);
      if (i === 0) d.text("Remarks", L, d.y, 9, true, GREY);
      d.text(t, L + 60, d.y, 9.5);
      d.y -= 13;
    }
  }

  // Design photos, three to a row, each whole and centred in its column.
  if (images.length) {
    const { cw, rows } = photoGrid(images.map((i) => i.width / i.height), CW, PHOTO_COLS, GAP);
    // The last row goes with the signatures, so they never sit alone on a page.
    const need = (k: number) => rows[k].h + GAP + (k === rows.length - 1 ? SIGN_H : 0);
    d.ensure(need(0) + 20);
    d.y -= 10;
    const label = `(${images.length} ${images.length === 1 ? "photo" : "photos"})`;
    d.text("Design photos", L, d.y, 10.5, true);
    d.text(label, L + d.width("Design photos", 10.5, true) + 6, d.y, 8.5, false, GREY);
    d.y -= 9;
    rows.forEach((row, k) => {
      d.ensure(need(k));
      row.items.forEach(({ i, w, h }, col) => {
        const x = L + col * (cw + GAP) + (cw - w) / 2;
        const y = d.y - (row.h + h) / 2;
        d.page.drawImage(images[i], { x, y, width: w, height: h });
        d.page.drawRectangle({ x, y, width: w, height: h, borderColor: LINE, borderWidth: 0.8 });
      });
      d.y -= row.h + GAP;
    });
    d.y -= 4;
  }

  // Signatures at the foot of the last page.
  d.ensure(SIGN_H);
  const sy = d.bottom + 26;
  const sw = CW * 0.32;
  d.text(`For ${COMPANY.name}`, R - d.width(`For ${COMPANY.name}`, 10, true), sy + 26, 10, true);
  d.page.drawLine({ start: { x: L, y: sy }, end: { x: L + sw, y: sy }, thickness: 0.8, color: INK });
  d.page.drawLine({ start: { x: R - sw, y: sy }, end: { x: R, y: sy }, thickness: 0.8, color: INK });
  d.text("Receiver's signature", L, sy - 13, 9.5, true);
  d.text(d.fit(j.name, sw, 9), L, sy - 25, 9, false, GREY);
  const auth = "Authorised signatory";
  d.text(auth, R - d.width(auth, 9.5, true), sy - 13, 9.5, true);
  const by = `Issued by ${c.createdBy}`;
  d.text(by, R - d.width(by, 9), sy - 25, 9, false, GREY);
  d.finish();
  return d.pages.length;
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

/** The business: name, address and contacts on the left, GST on the right, a navy rule under it. Drawn unscaled. */
function letterhead(d: Doc, logo: PDFImage) {
  const top = H - M;
  // The logo on the left (0.9 inch tall), the business beside it.
  const lh = 64;
  const lw = (lh * logo.width) / logo.height;
  d.page.drawImage(logo, { x: M, y: top - lh + 2, width: lw, height: lh });
  const x = M + lw + 12;
  d.text(COMPANY.name, x, top - 21, 22, true, ACCENT);
  d.text(COMPANY.address.join(" "), x, top - 38, 10, false, GREY);
  const contacts = COMPANY.contacts.map((c) => `${c.name}: ${c.phone}`).join("    ");
  d.text(contacts, x, top - 52, 10, true);
  const gst = `GSTIN: ${COMPANY.gstNo}`;
  d.text(gst, W - M - d.width(gst, 10.5, true), top - 10, 10.5, true, ACCENT);
  const ruleY = top - lh - 4;
  d.page.drawLine({ start: { x: M, y: ruleY }, end: { x: W - M, y: ruleY }, thickness: 2, color: ACCENT });
  d.y = (ruleY - 9) / d.s;
}

const PHOTO_COLS = 3;
const SIGN_H = 62; // the signature block at the foot of the last page

/**
 * Photos in a grid of `cols` equal columns, each fitted whole (never cropped or stretched) inside its
 * column's width and no taller than that width. `ratios` are width / height. A row is as tall as its
 * tallest photo, so rows of wide photos stay short.
 */
export function photoGrid(ratios: number[], width: number, cols: number, gap: number) {
  const cw = (width - gap * (cols - 1)) / cols;
  const fitted = ratios.map((r) => {
    const w = Math.min(cw, cw * r);
    return { w, h: w / r };
  });
  const rows: { h: number; items: { i: number; w: number; h: number }[] }[] = [];
  for (let i = 0; i < fitted.length; i += cols) {
    const items = fitted.slice(i, i + cols).map((f, k) => ({ i: i + k, ...f }));
    rows.push({ h: Math.max(...items.map((f) => f.h)), items });
  }
  return { cw, rows };
}

// A fabric box: header (design part · count), lumps down `per` columns, total at the foot.
const ROW = 13.5;
const BIG = 40;
const HEAD = 20;
const FOOT = 20;
const LUMP_W = 52; // narrowest lump column: "20." and "131.50" side by side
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

/**
 * A page cursor with the few drawing helpers the challan needs, adding pages as it runs out of room.
 * Every page draws scaled by `s` (body units: w, m, bottom, y) except inside unscaled() and the footer.
 */
class Doc {
  page: PDFPage;
  pages: PDFPage[] = [];
  y: number;
  /** In body units: page width, side margin, lowest line, where content starts. */
  w: number;
  m: number;
  bottom: number;
  private top: number;
  constructor(
    private pdf: PDFDocument,
    private font: PDFFont,
    private bold: PDFFont,
    private label: string,
    /** Where content starts on every page, in points (lower on the pre-printed pad). */
    top: number,
    readonly s: number,
  ) {
    this.w = W / s;
    this.m = M / s;
    this.bottom = BOTTOM / s;
    this.top = top / s;
    this.page = this.addPage();
    this.y = this.top;
  }
  private scaleUp(p: PDFPage) {
    p.pushOperators(pushGraphicsState(), concatTransformationMatrix(this.s, 0, 0, this.s, 0, 0));
  }
  private addPage() {
    const p = this.pdf.addPage([W, H]);
    this.scaleUp(p);
    this.pages.push(p);
    return p;
  }
  /** Draws in plain page points on the current page. */
  unscaled(draw: () => void) {
    this.page.pushOperators(popGraphicsState());
    draw();
    this.scaleUp(this.page);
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
  /** Room for `need` more body units, or a new page headed with the challan number. */
  ensure(need: number) {
    if (this.y - need >= this.bottom) return;
    this.page = this.addPage();
    this.text(`${COMPANY.name}  ·  ${this.label} (continued)`, this.m, this.top - 10, 9.5, true, GREY);
    this.y = this.top - 26;
  }
  /** Page footer on every page of this challan, unscaled: the note and "Page x of n". */
  finish() {
    const note = "Fabric sent for job work only, not for sale. Return the finished goods quoting this job number.";
    this.pages.forEach((p, i) => {
      p.pushOperators(popGraphicsState());
      p.drawLine({ start: { x: M, y: M + 6 }, end: { x: W - M, y: M + 6 }, thickness: 0.5, color: LINE });
      p.drawText(this.safe(note), { x: M, y: M - 6, size: 8, font: this.font, color: GREY });
      const pg = `${this.label}  ·  Page ${i + 1} of ${this.pages.length}`;
      p.drawText(pg, { x: W - M - this.font.widthOfTextAtSize(pg, 8), y: M - 6, size: 8, font: this.font, color: GREY });
    });
  }
}
