// Shared by client forms and Server Actions. Plain constants only: no Prisma imports here.
import { z } from "zod";

export const SIZES = ["S", "M", "L", "XL", "XXL", "XXXL", "XXXXL", "XXXXXL"] as const;
export const SIZE_LABEL: Record<(typeof SIZES)[number], string> = {
  S: "S", M: "M", L: "L", XL: "XL", XXL: "XXL", XXXL: "3XL", XXXXL: "4XL", XXXXXL: "5XL",
};
export const ROLES = ["ADMIN", "STAFF", "JOBBER"] as const;

/** One entry on the Masters page (a part or a catalogue type). */
export const masterSchema = z.object({
  name: z.string().trim().min(1, "Enter a name").max(40, "Name is too long (max 40)"),
  sort: z.coerce.number().int().min(0).max(999).default(0),
});

// No upper limit on a lump (owner's call): only what the database column holds, 8 digits before the point.
export const LUMP_MIN = 1;
export const MAX_LUMPS_PER_LINE = 100;

// Form libraries send undefined/null for untouched fields, so optional ones accept both.
const req = (label: string, max = 100) =>
  z.string({ required_error: `${label} is required` }).trim().min(1, `${label} is required`).max(max);
const opt = (max = 200) => z.string().trim().max(max).nullish().transform((v) => v || null);
const optMatch = (re: RegExp, msg: string) =>
  z.string().trim().nullish().refine((v) => !v || re.test(v), msg).transform((v) => v || null);
const optId = z.string().nullish().transform((v) => v || null);
/** An uploaded photo (see lib/photo.ts). */
/** Where an uploaded photo is stored: /photos/<key> (see lib/r2.ts). */
const photoUrl = z.string().regex(/^\/photos\/job-challan\/[0-9a-f-]{36}\.jpg$/, "Photo upload looks broken. Remove it and add it again.");
export const photoSchema = z.object({ url: photoUrl, publicId: z.string().max(300) });
const mobile = /^\d{10}$/;

export const passwordSchema = z.string().min(8, "Password must be at least 8 characters").max(72);

export const jobberSchema = z.object({
  name: req("Name"),
  gstNo: optMatch(/^[0-9]{2}[A-Z0-9]{13}$/, "GST no must be 15 characters, e.g. 24ABCDE1234F1Z5"),
  ownerName: opt(100),
  mobile1: z.string({ required_error: "Mobile 1 is required" }).trim().regex(mobile, "Mobile 1 must be 10 digits"),
  mobile2: optMatch(mobile, "Mobile 2 must be 10 digits"),
  address: opt(500),
  /** The jobber's login. A new password is optional when editing (blank keeps the current one). */
  username: z
    .string()
    .trim()
    .toLowerCase()
    .nullish()
    .transform((v) => v || null)
    .refine((v) => v === null || /^[a-z0-9._-]{3,30}$/.test(v), "User ID: 3-30 letters, digits, . _ -"),
  password: z
    .string()
    .nullish()
    .transform((v) => v || null)
    .refine((v) => v === null || passwordSchema.safeParse(v).success, "Password must be 8-72 characters"),
});

const count = (label: string, max: number) =>
  z.coerce.number().int(`${label} must be a whole number`).min(0).max(max);

export const catalogSchema = z
  .object({
    name: req("Name"),
    volume: opt(50),
    code: opt(50),
    fabric: opt(200),
    typeId: z.string().min(1, "Pick a catalogue type"),
    // Optional: blank means not known yet.
    piecesPerDesign: z.preprocess(
      (v) => (v === "" || v == null ? null : v),
      count("Pieces per design", 1_000_000).refine((n) => n > 0, "Pieces per design must be more than 0").nullable(),
    ),
    designs: z
      .array(z.object({ id: z.string().optional(), colourName: req("Design colour", 50) }))
      .min(1, "Add at least one design")
      .max(200),
    sizes: z.record(z.enum(SIZES), count("Size qty", 1_000_000)),
    /** Meters of fabric one piece of each part takes; parts left blank are skipped. */
    perPiece: z
      .array(
        z.object({
          partId: z.string().min(1),
          meters: z
            .string()
            .trim()
            .regex(/^\d{1,3}(\.\d{1,2})?$/, "Fabric per piece must be meters with up to 2 decimals")
            .refine((m) => toCents(m) > 0, "Fabric per piece must be more than 0"),
        }),
      )
      .max(50)
      .default([]),
    /** In display order; the first is the thumbnail. designId ties a photo to a design colour. */
    photos: z.array(photoSchema.extend({ designId: z.string().nullish().transform((v) => v ?? null) })).max(30, "Up to 30 photos").default([]),
  })
  .refine((c) => c.piecesPerDesign === null || sizeTotal(c.sizes) === c.piecesPerDesign, {
    message: "Size ratio must add up to pieces per design",
    path: ["sizes"],
  });

export function sizeTotal(sizes: Partial<Record<string, number>>) {
  return Object.values(sizes).reduce<number>((a, n) => a + (n ?? 0), 0);
}

// Meters travel as strings ("45.25") so nothing passes through float on the way to Decimal.
export const meterSchema = z
  .string()
  .trim()
  .regex(/^\d{1,8}(\.\d{1,2})?$/, "Meters must be a number with up to 2 decimals")
  .refine((m) => toCents(m) >= LUMP_MIN * 100, `Each lump must be at least ${LUMP_MIN} m`);

export const challanSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date is required"),
  jobberId: z.string().min(1, "Pick a jobber"),
  catalogId: z.string().min(1, "Pick a catalogue"),
  fabricDetail: opt(200),
  remarks: opt(500),
  /** Design photos, in display order. */
  photos: z.array(photoSchema).max(30, "Up to 30 photos").default([]),
  lines: z
    .array(
      z.object({
        designId: z.string().min(1, "Pick a design colour on every line"),
        partId: z.string().min(1, "Pick a part on every line"),
        lumps: z.array(meterSchema).min(1, "Every line needs at least one lump").max(MAX_LUMPS_PER_LINE),
      }),
    )
    .min(1, "Add at least one line"),
});

export const transferSchema = z.object({
  toJobberId: z.string().min(1, "Pick the new jobber"),
  type: z.enum(["FULL", "PARTIAL"]),
  lumpIds: z.array(z.string()).max(5000),
  note: opt(200),
});

export const taskSchema = z.object({
  title: req("Title", 200),
  description: opt(1000),
  assignedToUserId: z.string().min(1, "Pick who should do it"),
  dueAt: z.string().datetime().nullish().transform((v) => (v ? new Date(v) : null)),
  remindAt: z.string().datetime().nullish().transform((v) => (v ? new Date(v) : null)),
});

/** One design colour added to a catalogue straight from the job form. */
export const designNameSchema = req("Design colour", 50);

export const jobWorkSchema = z.object({
  // Not asked for any more: a new job is named after its catalogue (see createJob).
  title: z.string().trim().max(200).optional(),
  jobberId: z.string({ required_error: "Pick a jobber" }).min(1, "Pick a jobber"),
  catalogId: optId,
  pieces: z.coerce
    .number()
    .int("Pieces must be a whole number")
    .min(1)
    .max(10_000_000)
    .nullish()
    .transform((v) => v ?? null),
  dueDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullish()
    .transform((v) => v || null),
  notes: opt(1000),
});

/** A new job carries its fabric: the job fields plus the challan's date, catalogue, lines and lumps. */
export const newJobSchema = jobWorkSchema.merge(challanSchema.omit({ remarks: true }));

/**
 * Office QC on receipt: pieces received, how many of those are rejected, and any other issues.
 * Not received (sent − received) is worked out on the server. No problems means it passed;
 * otherwise the office either accepts and closes the job (problems stay open to follow up) or
 * sends it back to the jobber for rework.
 */
export const qcSchema = z
  .object({
    receivedPieces: z.coerce.number().int().min(0).max(10_000_000).nullish().transform((v) => v ?? null),
    rejectedPieces: z.coerce.number().int().min(0).max(10_000_000).nullish().transform((v) => v ?? 0),
    rejectReason: opt(300),
    issues: z
      .array(
        z.object({
          type: z.enum(["MISSING", "DEFECTIVE", "NOT_DONE"], { required_error: "Pick what's wrong" }),
          qty: z.coerce.number().int().min(1, "Quantity must be at least 1").max(10_000_000).nullish().transform((v) => v ?? null),
          note: opt(300),
        }),
      )
      .max(50)
      .default([]),
    outcome: z.enum(["ACCEPT", "REWORK"]),
    notes: opt(1000),
  })
  .refine((q) => q.receivedPieces === null || q.rejectedPieces <= q.receivedPieces, {
    message: "Rejected can't be more than received",
    path: ["rejectedPieces"],
  });

/** First error message, for showing under a form. */
export function firstError(e: z.ZodError) {
  return e.issues[0]?.message ?? "Invalid input";
}

// Exact 2-decimal arithmetic on integers; used for live totals and server-side totals alike.
export function toCents(m: string) {
  const [i, f = ""] = m.trim().split(".");
  return Number(i || 0) * 100 + Number((f + "00").slice(0, 2));
}

export function sumMeters(meters: string[]) {
  const cents = meters.reduce((a, m) => (/^\d+(\.\d*)?$/.test(m.trim()) ? a + toCents(m) : a), 0);
  return (cents / 100).toFixed(2);
}

/** Whole pieces the meters make at `perPiece` m each; null when there's no per-piece figure. */
export function piecesFrom(meters: string[], perPiece?: string | null) {
  const per = perPiece ? toCents(perPiece) : 0;
  return per > 0 ? Math.floor(toCents(sumMeters(meters)) / per) : null;
}

/**
 * Pieces a job's fabric should make. Per design, each part gives meters ÷ fabric per piece; a set
 * needs every part, so the design makes as many as its scarcest part. Designs add up. Parts with
 * no per-piece figure are left out; null when none has one.
 */
export function estimatePieces(lines: { designId?: string; partId?: string; lumps: string[] }[], perPiece: Record<string, string>) {
  const byDesign = new Map<string, Map<string, string[]>>();
  for (const l of lines) {
    if (!l.designId || !l.partId || !perPiece[l.partId]) continue;
    const parts = byDesign.get(l.designId) ?? new Map<string, string[]>();
    parts.set(l.partId, [...(parts.get(l.partId) ?? []), ...l.lumps]);
    byDesign.set(l.designId, parts);
  }
  if (!byDesign.size) return null;
  let total = 0;
  for (const parts of byDesign.values()) total += Math.min(...[...parts].map(([p, m]) => piecesFrom(m, perPiece[p])!));
  return total;
}

/** jobs: the jobs that fabric went out on, whose cards open from the cell. */
export type HoldingCell = { m: string; jobber: string; jobs?: { id: string; no: string }[] };

/**
 * Catalogue "By design & part": one row per design when each of its parts is with a single
 * jobber ("Top 78.00 (Apex) · Pant 70.00 (Surendra)"); a design whose same part is split between
 * jobbers keeps one row per jobber, so who holds how much stays clear.
 */
export function groupHoldings(
  rows: { designId: string; design: string; jobber: string; meters: Record<string, string[]>; jobs?: Record<string, { id: string; no: string }[]> }[],
) {
  const byDesign = new Map<string, typeof rows>();
  for (const r of rows) byDesign.set(r.designId, [...(byDesign.get(r.designId) ?? []), r]);
  const out: { key: string; design: string; jobbers: string; cells: Record<string, HoldingCell>; total: string }[] = [];
  for (const [designId, rs] of byDesign) {
    const parts = rs.flatMap((r) => Object.keys(r.meters));
    const split = new Set(parts).size < parts.length;
    for (const g of split ? rs.map((r) => [r]) : [rs]) {
      const cells: Record<string, HoldingCell> = {};
      for (const r of g) for (const [p, m] of Object.entries(r.meters)) cells[p] = { m: sumMeters(m), jobber: r.jobber, ...(r.jobs?.[p] && { jobs: r.jobs[p] }) };
      out.push({
        key: `${designId}:${g.map((r) => r.jobber).join("+")}`,
        design: g[0].design,
        jobbers: g.map((r) => r.jobber).join(", "),
        cells,
        total: sumMeters(g.flatMap((r) => Object.values(r.meters).flat())),
      });
    }
  }
  return out.sort((a, b) => a.design.localeCompare(b.design) || a.jobbers.localeCompare(b.jobbers));
}
