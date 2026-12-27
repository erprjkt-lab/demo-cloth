// Self-check for the validation rules that guard money-like data. Run: npm run check
import assert from "node:assert/strict";
import { catalogSchema, challanSchema, estimatePieces, masterSchema, piecesFrom, qcSchema, sumMeters, taskSchema } from "../src/lib/validation";
import { challanNo, dueLabel } from "../src/lib/format";
import { photoGrid } from "../src/lib/challan-pdf";
import { canSetStatus, nextStatus, piecesDue } from "../src/lib/jobs";
import { groupHoldings } from "../src/lib/validation";
import { can, effectivePerms } from "../src/lib/permissions";

const line = (lumps: string[]) => ({ designId: "d1", partId: "p1", lumps });
const challan = (lumps: string[]) => ({
  date: "2026-11-18",
  jobberId: "j1",
  catalogId: "c1",
  fabricDetail: "",
  remarks: "",
  photos: [],
  lines: [line(lumps)],
});

// No upper limit on a lump (owner's call), only the column's 8 digits before the point.
assert.equal(challanSchema.safeParse(challan(["750", "12500.5", "49535449"])).success, true);
assert.equal(challanSchema.safeParse(challan(["123456789"])).success, false);
assert.equal(challanSchema.safeParse(challan(["0.5"])).success, false);
assert.equal(challanSchema.safeParse(challan(["12.345"])).success, false);
assert.equal(challanSchema.safeParse(challan(["abc"])).success, false);
assert.equal(challanSchema.safeParse(challan([])).success, false);
assert.equal(challanSchema.safeParse(challan(["45.5", "120", "22.25"])).success, true);

// Pieces from fabric: 100 m of shirt at 2 m = 50; a shirt+pant set is limited by the scarcer part.
assert.equal(piecesFrom(["60", "40"], "2"), 50);
assert.equal(piecesFrom(["10"], "3"), 3); // rounded down
assert.equal(piecesFrom(["10"], null), null);
const per = { shirt: "2", pant: "3" };
assert.equal(estimatePieces([{ designId: "blue", partId: "shirt", lumps: ["100"] }, { designId: "blue", partId: "pant", lumps: ["90"] }], per), 30);
assert.equal(
  estimatePieces([{ designId: "blue", partId: "shirt", lumps: ["100"] }, { designId: "red", partId: "shirt", lumps: ["20"] }], per),
  60,
);
assert.equal(estimatePieces([{ designId: "blue", partId: "dupatta", lumps: ["100"] }], per), null); // no figure for that part

// Exact decimals: float would give 0.30000000000000004.
assert.equal(sumMeters(["0.1", "0.2"]), "0.30");
assert.equal(sumMeters(["45.5", "120", "22.25", ""]), "187.75");
assert.equal(sumMeters(Array(100).fill("99.99")), "9999.00");

// PDF example: S-XL at 50 and XXL-5XL at 200 = 1000 per design.
const catalog = (pieces: number | null, big: number) => ({
  name: "Sajni",
  volume: "Vol 2",
  code: "",
  fabric: "",
  typeId: "t1",
  piecesPerDesign: pieces,
  designs: [{ colourName: "Green" }],
  sizes: { S: 50, M: 50, L: 50, XL: 50, XXL: big, XXXL: big, XXXXL: big, XXXXXL: big },
  photos: [{ url: `/photos/job-challan/${"a".repeat(8)}-aaaa-aaaa-aaaa-${"a".repeat(12)}.jpg`, publicId: "a" }, { url: `/photos/job-challan/${"b".repeat(8)}-bbbb-bbbb-bbbb-${"b".repeat(12)}.jpg`, publicId: "b", designId: "d1" }],
});
assert.equal(catalogSchema.safeParse(catalog(1000, 200)).success, true);
assert.equal(catalogSchema.safeParse(catalog(1000, 200)).data?.photos[0].designId, null);
assert.equal(catalogSchema.safeParse({ ...catalog(1000, 200), photos: [{ url: "https://evil.example/a.jpg", publicId: "a" }] }).success, false);
assert.equal(catalogSchema.safeParse(catalog(1000, 199)).success, false);
assert.equal(catalogSchema.safeParse(catalog(null, 199)).success, true); // pieces per design is optional
assert.equal(catalogSchema.safeParse({ ...catalog(null, 0), piecesPerDesign: "" }).data?.piecesPerDesign, null);

// Tasks: optional fields may arrive as undefined from the form; dates are ISO strings.
const task = (dueAt?: string) => ({ title: "Sample", assignedToUserId: "u1", dueAt });
assert.equal(taskSchema.safeParse(task()).success, true);
assert.equal(taskSchema.safeParse(task("2026-11-18T05:00:00.000Z")).success, true);
assert.equal(taskSchema.safeParse(task("tomorrow")).success, false);
assert.equal(challanNo(7), "CH-0007");

// Job status: jobbers only take their own next step; office can correct anything.
assert.equal(nextStatus("ASSIGNED"), "MATERIAL_RECEIVED");
assert.equal(nextStatus("COMPLETED"), undefined);
assert.equal(canSetStatus("JOBBER", "ASSIGNED", "MATERIAL_RECEIVED"), true);
assert.equal(canSetStatus("JOBBER", "ASSIGNED", "IN_PROGRESS"), false); // no skipping
assert.equal(canSetStatus("JOBBER", "SENT_BACK", "COMPLETED"), false); // office confirms receipt
assert.equal(canSetStatus("JOBBER", "IN_PROGRESS", "MATERIAL_RECEIVED"), false); // no going back
assert.equal(canSetStatus("STAFF", "SENT_BACK", "COMPLETED"), true);
assert.equal(canSetStatus("STAFF", "FINISHED", "IN_PROGRESS"), true);
// Draft: entered only on create, left only through approval, never via a plain status change.
assert.equal(nextStatus("DRAFT"), "ASSIGNED");
assert.equal(canSetStatus("ADMIN", "DRAFT", "ASSIGNED"), false);
assert.equal(canSetStatus("ADMIN", "IN_PROGRESS", "DRAFT"), false);
assert.equal(canSetStatus("JOBBER", "DRAFT", "ASSIGNED"), false);
// Approving is admin-only by default; it can be granted per user.
assert.equal(can(effectivePerms("STAFF", []), "jobs", "approve"), false);
assert.equal(can(effectivePerms("ADMIN", []), "jobs", "approve"), true);
assert.equal(
  can(effectivePerms("STAFF", [{ module: "jobs", read: true, write: true, modify: true, delete: false, approve: true }]), "jobs", "approve"),
  true,
);
assert.equal(can(effectivePerms("STAFF", []), "catalogs", "approve"), false); // only Job Work has Approve

// Permissions: role defaults, per-user overrides, admin can't be locked out.
const staff = effectivePerms("STAFF", []);
assert.equal(can(staff, "catalogs", "write"), true);
assert.equal(can(staff, "catalogs", "delete"), false);
assert.equal(can(staff, "masters"), false);
const custom = effectivePerms("STAFF", [{ module: "catalogs", read: true, write: false, modify: false, delete: true, approve: false }]);
assert.equal(can(custom, "catalogs", "write"), false);
assert.equal(can(custom, "catalogs", "delete"), true);
assert.equal(can(effectivePerms("JOBBER", []), "catalogs"), false);
assert.equal(can(effectivePerms("ADMIN", [{ module: "masters", read: false, write: false, modify: false, delete: false, approve: false }]), "masters", "modify"), true);
// Jobbers have no delete action, whatever is saved.
assert.equal(can(effectivePerms("STAFF", [{ module: "jobbers", read: true, write: true, modify: true, delete: true, approve: true }]), "jobbers", "delete"), false);

// QC on receipt: counts must make sense (rework with nothing wrong is refused on the server).
assert.equal(qcSchema.safeParse({ receivedPieces: 1000, outcome: "ACCEPT" }).success, true);
assert.equal(qcSchema.safeParse({ receivedPieces: 990, rejectedPieces: 5, rejectReason: "loose stitching", outcome: "REWORK" }).success, true);
assert.equal(qcSchema.safeParse({ receivedPieces: 10, rejectedPieces: 11, outcome: "ACCEPT" }).success, false); // rejected > received
assert.equal(qcSchema.safeParse({ outcome: "REWORK", issues: [{ type: "DEFECTIVE", qty: 3, note: "loose stitching" }] }).success, true);
assert.equal(qcSchema.safeParse({ outcome: "ACCEPT", issues: [{ type: "MISSING", qty: 0 }] }).success, false);
assert.equal(qcSchema.safeParse({ outcome: "ACCEPT", issues: [{ type: "LOST" }] }).success, false);

// Due labels count calendar days in IST, so 23:30 IST tonight is still "Today".
const now = new Date("2026-11-20T06:00:00Z"); // 11:30 IST
assert.equal(dueLabel(new Date("2026-11-20T18:00:00Z"), now).text, "Today"); // 23:30 IST
assert.equal(dueLabel(new Date("2026-11-20T19:00:00Z"), now).text, "Tomorrow"); // 00:30 IST next day
assert.equal(dueLabel(new Date("2026-11-18T06:00:00Z"), now).text, "Overdue 2 days");
assert.equal(dueLabel(new Date("2026-11-25T06:00:00Z"), now).text, "In 5 days");

console.log("check: all passed");

// Masters: names are trimmed, required and capped; order defaults to 0.
assert.deepEqual(masterSchema.parse({ name: "  Kurti " }), { name: "Kurti", sort: 0 });
assert.equal(masterSchema.safeParse({ name: "   " }).success, false);
assert.equal(masterSchema.safeParse({ name: "x".repeat(41) }).success, false);
console.log("check: masters passed");

// QC after rework: only the pieces that went back are due, not the whole job again.
assert.equal(piecesDue(100, null), 100); // first QC
assert.equal(piecesDue(100, { result: "REWORK", issues: [{ qty: 10 }] }), 10); // 90 accepted, 10 sent back
assert.equal(piecesDue(100, { result: "REWORK", issues: [{ qty: 10 }, { qty: 5 }] }), 15);
assert.equal(piecesDue(100, { result: "REWORK", issues: [{ qty: null }] }), 100); // rework named no quantity
assert.equal(piecesDue(100, { result: "REWORK", issues: [{ qty: 80 }, { qty: 40 }] }), 100); // never more than sent
assert.equal(piecesDue(100, { result: "ISSUES_ACCEPTED", issues: [{ qty: 10 }] }), 100);
assert.equal(piecesDue(null, { result: "REWORK", issues: [{ qty: 10 }] }), null);
console.log("check: qc rework pieces passed");

// Catalogue "By design & part": one row per design unless the same part is split between jobbers.
{
  const h = (designId: string, jobber: string, meters: Record<string, string[]>) => ({ designId, design: designId, jobber, meters });
  const one = groupHoldings([h("red", "Apex", { top: ["78"] }), h("red", "Surendra", { pant: ["70"] })]);
  assert.equal(one.length, 1); // Top with Apex, Pant with Surendra → a single red row
  assert.deepEqual(one[0].cells, { top: { m: "78.00", jobber: "Apex" }, pant: { m: "70.00", jobber: "Surendra" } });
  assert.equal(one[0].total, "148.00");
  const split = groupHoldings([h("red", "Apex", { top: ["50"] }), h("red", "Meet", { top: ["28"], pant: ["10"] })]);
  assert.equal(split.length, 2); // Top held by two jobbers → one row each
  assert.deepEqual(split.map((r) => [r.jobbers, r.total]), [["Apex", "50.00"], ["Meet", "38.00"]]);
  assert.equal(groupHoldings([h("red", "A", { top: ["1"] }), h("blue", "A", { top: ["2"] })]).length, 2); // designs never merge
  const jobs = [{ id: "j1", no: "JW-0001" }];
  assert.deepEqual(groupHoldings([{ ...h("red", "A", { top: ["1"] }), jobs: { top: jobs } }])[0].cells.top.jobs, jobs); // the cell's challans
}
console.log("check: catalogue holdings grouping passed");

// Challan photos: three columns; each photo fits its column whole; a row is as tall as its tallest photo.
{
  const { cw, rows } = photoGrid([4, 1, 0.75, 2], 400, 3, 10); // cw = (400 - 20) / 3
  assert.equal(rows.length, 2);
  assert.deepEqual(rows[0].items.map((f) => [f.w, f.h]), [[cw, cw / 4], [cw, cw], [cw * 0.75, cw]]);
  assert.equal(rows[0].h, cw);
  assert.equal(rows[1].h, cw / 2); // a row of one wide photo stays short
  console.log("check: challan photo grid passed");
}
