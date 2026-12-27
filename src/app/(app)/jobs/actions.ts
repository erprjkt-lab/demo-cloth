"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { db } from "@/lib/db";
import { jobScope, requirePerm } from "@/lib/auth";
import { canSetStatus, JOB_STATUS, JOB_STEPS, jobNo, piecesDue, QC_ISSUE_LABEL, QC_RESULT, type JobStatus } from "@/lib/jobs";
import { pushToJobber, pushToUser } from "@/lib/push";
import { activeMasters } from "@/lib/masters";
import { z } from "zod";
import { firstError, newJobSchema, photoSchema, qcSchema, sumMeters } from "@/lib/validation";
import { loadJobs } from "./load";

type Result = { error?: string };
const toDate = (d: string | null) => (d ? new Date(`${d}T00:00:00Z`) : null);

/**
 * A new job with the fabric it takes (what used to be a separate challan): one nested create, one
 * transaction. Always a draft: the jobber sees nothing until someone with Approve access approves it.
 */
export async function createJob(input: unknown): Promise<Result & { id?: string }> {
  const me = await requirePerm("jobs", "write");
  if (me.role === "JOBBER") return { error: "Not allowed" };
  const parsed = newJobSchema.safeParse(input);
  if (!parsed.success) return { error: firstError(parsed.error) };
  const { title, pieces, dueDate, notes, date, lines, photos, ...fabric } = parsed.data;

  const [jobber, checked] = await Promise.all([db.jobber.findFirst({ where: { id: fabric.jobberId, deletedAt: null } }), checkFabric(fabric.catalogId, lines)]);
  if (!jobber) return { error: "Jobber not found" };
  if ("error" in checked) return checked;
  const { catalog } = checked;

  // No totals are stored; they are always summed from lumps.
  const job = await db.jobWork.create({
    data: {
      // Jobs are known by number and catalogue; the title (used in notifications) is the catalogue's name.
      title: title || `${catalog.name} ${catalog.volume ?? ""}`.trim(),
      pieces,
      notes,
      dueDate: toDate(dueDate),
      jobberId: fabric.jobberId,
      catalogId: fabric.catalogId,
      createdById: me.id,
      status: "DRAFT",
      logs: { create: { status: "DRAFT", userId: me.id, note: "Draft created" } },
      challans: {
        create: {
          ...fabric,
          date: toDate(date)!,
          createdById: me.id,
          photos: { create: photoRows(photos) },
          lines: {
            create: lines.map((l) => ({
              designId: l.designId,
              partId: l.partId,
              lumps: { create: l.lumps.map((meters, i) => ({ seq: i + 1, meters })) },
            })),
          },
        },
      },
    },
  });
  revalidatePath("/jobs");
  return { id: job.id };
}

/**
 * Edits a job and its fabric: dates, catalogue, pieces, fabric detail, photos, remarks and the lines and
 * lumps (replaced as a whole). Not the jobber: moving the fabric to someone else is a transfer.
 */
export async function updateJob(id: string, input: unknown): Promise<Result & { id?: string }> {
  const me = await requirePerm("jobs", "modify");
  if (me.role === "JOBBER") return { error: "Jobbers can only update the status of their jobs" };
  const parsed = newJobSchema.safeParse(input);
  if (!parsed.success) return { error: firstError(parsed.error) };
  const { pieces, dueDate, notes, date, lines, catalogId, fabricDetail, photos } = parsed.data;

  const job = await db.jobWork.findFirst({
    where: { id, deletedAt: null },
    select: {
      jobberId: true,
      catalogId: true,
      challans: { where: { deletedAt: null }, orderBy: { no: "asc" }, take: 1, select: { id: true, lines: { select: { partId: true } } } },
    },
  });
  if (!job) return { error: "Job not found" };
  const current = job.challans[0];
  // A part switched off in Masters may stay on the lines that already had it, and the job may keep its
  // catalogue even if that has since been deleted.
  const checked = await checkFabric(catalogId, lines, current?.lines.map((l) => l.partId), job.catalogId);
  if ("error" in checked) return checked;
  const { catalog } = checked;

  const fabric = {
    date: toDate(date)!,
    catalogId,
    fabricDetail,
    photos: { create: photoRows(photos) },
    lines: {
      create: lines.map((l) => ({ designId: l.designId, partId: l.partId, lumps: { create: l.lumps.map((meters, i) => ({ seq: i + 1, meters })) } })),
    },
  };
  // One nested write, so the job and its fabric change together or not at all.
  await db.jobWork.update({
    where: { id },
    data: {
      title: `${catalog.name} ${catalog.volume ?? ""}`.trim(),
      catalogId,
      pieces,
      notes,
      dueDate: toDate(dueDate),
      challans: current
        ? { update: { where: { id: current.id }, data: { ...fabric, lines: { deleteMany: {}, ...fabric.lines }, photos: { deleteMany: {}, ...fabric.photos } } } }
        : { create: { ...fabric, jobberId: job.jobberId, createdById: me.id } },
    },
  });
  revalidatePath("/jobs");
  return { id };
}

// ponytail: a removed photo stays in R2, like removed catalogue photos; add a cleanup job if storage gets tight.
const photoRows = (photos: { url: string; publicId: string }[]) => photos.map((p, sort) => ({ url: p.url, publicId: p.publicId, sort }));

/**
 * The catalogue exists (or is `keepCatalog`, even if deleted), every line's design is from it, and every
 * part is active (or in `keepParts`).
 */
async function checkFabric(catalogId: string, lines: { designId: string; partId: string }[], keepParts: string[] = [], keepCatalog?: string | null) {
  const catalog = await db.catalog.findFirst({
    where: { id: catalogId, ...(catalogId === keepCatalog ? {} : { deletedAt: null }) },
    include: { designs: { select: { id: true } } },
  });
  if (!catalog) return { error: "Catalogue not found" };
  const designIds = new Set(catalog.designs.map((d) => d.id));
  if (!lines.every((l) => designIds.has(l.designId))) return { error: "A design does not belong to this catalogue" };
  const newParts = lines.map((l) => l.partId).filter((p) => !keepParts.includes(p));
  if (!(await activeMasters("PART", newParts))) return { error: "Pick a part from the list on every line" };
  return { catalog };
}

/** Draft → Assigned: the job appears on the jobber's phone and they are notified. */
export async function approveJob(id: string, note?: string): Promise<Result> {
  const me = await requirePerm("jobs", "approve");
  if (me.role === "JOBBER") return { error: "Not allowed" };
  const job = await db.jobWork.findFirst({ where: { id, deletedAt: null } });
  if (!job) return { error: "Job not found" };

  const updated = await db.$transaction(async (tx) => {
    const r = await tx.jobWork.updateMany({ where: { id, status: "DRAFT" }, data: { status: "ASSIGNED" } });
    if (r.count === 1) {
      await tx.jobStatusLog.create({
        data: { jobWorkId: id, status: "ASSIGNED", userId: me.id, note: note?.trim().slice(0, 500) || `Approved by ${me.name}` },
      });
    }
    return r.count === 1;
  });
  if (!updated) return { error: "Only draft jobs can be approved" };

  after(() => pushToJobber(job.jobberId, { title: `New job ${jobNo(job.no)}`, body: job.title, url: "/jobs" }));
  revalidatePath("/jobs");
  return {};
}

export async function setJobStatus(id: string, to: JobStatus, note?: string): Promise<Result> {
  const me = await requirePerm("jobs", "modify");
  if (!JOB_STEPS.includes(to)) return { error: "Unknown status" };
  const job = await db.jobWork.findFirst({ where: { id, deletedAt: null, ...jobScope(me) } });
  if (!job) return { error: "Job not found" };
  if (!canSetStatus(me.role, job.status, to)) return { error: `This job can't be moved to ${JOB_STATUS[to].label}` };

  try {
    await db.$transaction(async (tx) => {
      // Filter on the old status so two people updating at once can't both win.
      const r = await tx.jobWork.updateMany({ where: { id, status: job.status }, data: { status: to } });
      if (r.count !== 1) throw new Error("stale");
      await tx.jobStatusLog.create({ data: { jobWorkId: id, status: to, userId: me.id, note: note?.trim().slice(0, 500) || null } });
    });
  } catch {
    return { error: "This job was just updated by someone else. Refresh and try again." };
  }

  const msg = { title: `${jobNo(job.no)}: ${JOB_STATUS[to].label}`, body: `${job.title} (by ${me.name})`, url: "/jobs" };
  // Push after the response so the user is not kept waiting on push services.
  after(() => (me.role === "JOBBER" ? pushToUser(job.createdById, msg) : pushToJobber(job.jobberId, msg)));
  revalidatePath("/jobs");
  return {};
}

/** Replaces the design photos on a job's fabric entry (the whole list, in order). */
export async function setFabricPhotos(challanId: string, photos: unknown): Promise<Result> {
  const me = await requirePerm("jobs", "modify");
  if (me.role === "JOBBER") return { error: "Not allowed" };
  const parsed = z.array(photoSchema).max(30, "Up to 30 photos").safeParse(photos);
  if (!parsed.success) return { error: "Photo upload looks broken. Remove it and add it again." };
  const challan = await db.challan.findFirst({ where: { id: challanId, deletedAt: null }, select: { id: true } });
  if (!challan) return { error: "Job not found" };
  await db.challan.update({ where: { id: challanId }, data: { photos: { deleteMany: {}, create: photoRows(parsed.data) } } });
  revalidatePath("/jobs");
  return {};
}

export async function deleteJob(id: string): Promise<Result> {
  await requirePerm("jobs", "delete");
  await db.jobWork.update({ where: { id }, data: { deletedAt: new Date() } });
  revalidatePath("/jobs");
  return {};
}

/** One job as the Job Work list has it (same access rules), for the view-only job card on other pages. */
export async function getJobRow(id: string) {
  const { rows } = await loadJobs(id);
  return rows[0] ?? null;
}

/** Everything the View drawer shows: status history and the fabric sent with the job. */
export async function getJobDetail(id: string) {
  const me = await requirePerm("jobs");
  const job = await db.jobWork.findFirst({
    where: { id, deletedAt: null, ...jobScope(me) },
    include: {
      createdBy: { select: { name: true } },
      logs: { orderBy: { createdAt: "asc" }, include: { user: { select: { name: true } } } },
      challans: {
        where: { deletedAt: null },
        orderBy: { no: "asc" },
        select: {
          id: true,
          date: true,
          fabricDetail: true,
          remarks: true,
          photos: { orderBy: { sort: "asc" }, select: { url: true, publicId: true } },
          lines: {
            select: {
              id: true,
              design: { select: { colourName: true } },
              part: { select: { name: true, sort: true } },
              lumps: { orderBy: { seq: "asc" }, select: { meters: true } },
            },
          },
        },
      },
      qcs: {
        orderBy: { createdAt: "desc" },
        include: {
          createdBy: { select: { name: true } },
          issues: true,
        },
      },
    },
  });
  if (!job) return null;
  return {
    id: job.id,
    createdBy: job.createdBy.name,
    createdAt: job.createdAt,
    logs: job.logs.map((l) => ({ id: l.id, status: l.status, note: l.note, by: l.user.name, at: l.createdAt })),
    // The fabric that went out with the job (older jobs may have several entries).
    fabric: job.challans.map((c) => ({
      id: c.id,
      date: c.date,
      fabricDetail: c.fabricDetail,
      remarks: c.remarks,
      photos: c.photos,
      lines: [...c.lines]
        .sort((a, b) => a.design.colourName.localeCompare(b.design.colourName) || a.part.sort - b.part.sort)
        .map((l) => {
          const lumps = l.lumps.map((x) => x.meters.toString());
          return { id: l.id, design: l.design.colourName, part: l.part.name, lumps, total: sumMeters(lumps) };
        }),
    })),
    qcs: job.qcs.map((q) => ({
      id: q.id,
      at: q.createdAt,
      by: q.createdBy.name,
      result: q.result,
      receivedPieces: q.receivedPieces,
      missingPieces: q.missingPieces,
      rejectedPieces: q.rejectedPieces,
      notes: q.notes,
      issues: q.issues.map((i) => ({
        id: i.id,
        type: i.type,
        qty: i.qty,
        note: i.note,
      })),
    })),
  };
}

/**
 * Sent Back → QC. Not received (sent − received) and rejected pieces become open issues, along
 * with any other issue listed. No issues: Completed. Issues + accept: Completed, the shortfall is
 * accepted as final (kept in the QC log, never counted as open). Issues + rework: the goods go back to the jobber as Fabric Received, so their next
 * step is to start the work again ("Start rework"), with the list of what to fix.
 */
export async function confirmReceipt(id: string, input: unknown): Promise<Result> {
  const me = await requirePerm("jobs", "modify");
  if (me.role === "JOBBER") return { error: "Only the office confirms receipt" };
  const parsed = qcSchema.safeParse(input);
  if (!parsed.success) return { error: firstError(parsed.error) };
  const { receivedPieces, rejectedPieces, rejectReason, outcome, notes } = parsed.data;

  const job = await db.jobWork.findFirst({
    where: { id, deletedAt: null },
    include: { qcs: { orderBy: { createdAt: "desc" }, take: 1, select: { id: true, result: true, issues: { select: { qty: true } } } } },
  });
  if (!job) return { error: "Job not found" };
  if (job.status !== "SENT_BACK") return { error: "Only jobs the jobber has sent back can be received" };
  // After a rework only the pieces sent back for it are due, not the whole job again.
  const lastQc = job.qcs[0];
  const due = piecesDue(job.pieces, lastQc);
  if (due !== null && receivedPieces !== null && receivedPieces > due) {
    return { error: `Received can't be more than the ${due} pieces due back` };
  }

  // Counts are worked out here, never trusted from the client.
  const missingPieces = due !== null && receivedPieces !== null ? due - receivedPieces : null;
  const issues = [
    ...(missingPieces ? [{ type: "MISSING" as const, qty: missingPieces, note: "Not received" }] : []),
    ...(rejectedPieces ? [{ type: "DEFECTIVE" as const, qty: rejectedPieces, note: rejectReason ?? "Rejected in QC" }] : []),
    ...parsed.data.issues,
  ];
  if (outcome === "REWORK" && issues.length === 0) return { error: "Nothing is rejected or missing, so there's nothing to rework" };

  const result = issues.length === 0 ? "PASSED" : outcome === "REWORK" ? "REWORK" : "ISSUES_ACCEPTED";
  const to = result === "REWORK" ? "MATERIAL_RECEIVED" : "COMPLETED";
  const issueText = issues.map((i) => `${i.qty ? `${i.qty} ` : ""}${QC_ISSUE_LABEL[i.type].toLowerCase()}${i.note ? ` (${i.note})` : ""}`).join(", ");
  const summary = [
    QC_RESULT[result].label,
    receivedPieces !== null ? `${receivedPieces} pcs received` : null,
    issueText || null,
    notes,
  ]
    .filter(Boolean)
    .join(" · ");

  try {
    await db.$transaction(async (tx) => {
      const r = await tx.jobWork.updateMany({ where: { id, status: "SENT_BACK" }, data: { status: to } });
      if (r.count !== 1) throw new Error("stale");
      await tx.jobQc.create({
        data: {
          jobWorkId: id,
          receivedPieces,
          missingPieces,
          rejectedPieces,
          result,
          notes,
          createdById: me.id,
          // Accepted shortfall (e.g. 10 pieces lost) is settled now; only rework leaves issues open.
          issues: { create: result === "ISSUES_ACCEPTED" ? issues.map((i) => ({ ...i, resolvedAt: new Date(), resolvedById: me.id })) : issues },
        },
      });
      await tx.jobStatusLog.create({ data: { jobWorkId: id, status: to, userId: me.id, note: summary.slice(0, 500) } });
      // This round re-checks what the rework was for, so its issues are replaced by this QC's.
      if (lastQc?.result === "REWORK") {
        await tx.qcIssue.updateMany({ where: { qcId: lastQc.id, resolvedAt: null }, data: { resolvedAt: new Date(), resolvedById: me.id } });
      }
      // A clean pass after rework means the earlier issues were fixed.
      if (result === "PASSED") {
        await tx.qcIssue.updateMany({ where: { qc: { jobWorkId: id }, resolvedAt: null }, data: { resolvedAt: new Date(), resolvedById: me.id } });
      }
    });
  } catch {
    return { error: "This job was just updated by someone else. Refresh and try again." };
  }

  after(() => pushToJobber(job.jobberId, {
    title: result === "REWORK" ? `${jobNo(job.no)} needs rework` : `${jobNo(job.no)} received`,
    body: result === "REWORK" ? issueText : QC_RESULT[result].label,
    url: "/jobs",
  }));
  revalidatePath("/jobs");
  return {};
}
