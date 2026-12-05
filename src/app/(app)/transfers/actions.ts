"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { db } from "@/lib/db";
import { requirePerm } from "@/lib/auth";
import { challanNo, today } from "@/lib/format";
import { jobNo, TRANSFERABLE, type JobStatus } from "@/lib/jobs";
import { pushToJobber } from "@/lib/push";
import { firstError, sumMeters } from "@/lib/validation";

const jobTransferSchema = z.object({
  jobWorkId: z.string({ required_error: "Pick the job" }).min(1, "Pick the job"),
  toJobberId: z.string({ required_error: "Pick the new jobber" }).min(1, "Pick the new jobber"),
  moveChallans: z.boolean().default(true),
  note: z.string().trim().max(200).nullish(),
  /** Some of the fabric only: these lumps go to a new job for the new jobber. Empty: the whole job moves. */
  lumpIds: z.array(z.string()).max(5000).default([]),
  /** With lumpIds: pieces the new job is to make, taken off this job's pieces. */
  pieces: z.number().int().min(1, "Pieces must be at least 1").max(10_000_000).nullish(),
});

/** The fabric still with the job's jobber, lump by lump, for picking what to move. */
export async function getTransferFabric(jobWorkId: string) {
  const me = await requirePerm("transfers", "write");
  if (me.role === "JOBBER") return null;
  const job = await db.jobWork.findFirst({
    where: { id: jobWorkId, deletedAt: null },
    select: {
      pieces: true,
      jobberId: true,
      challans: {
        where: { deletedAt: null },
        select: {
          jobberId: true,
          lines: {
            select: {
              id: true,
              design: { select: { colourName: true } },
              part: { select: { name: true, sort: true } },
              lumps: { orderBy: { seq: "asc" }, select: { id: true, meters: true } },
            },
          },
        },
      },
    },
  });
  if (!job) return null;
  const lines = job.challans
    .filter((c) => c.jobberId === job.jobberId)
    .flatMap((c) => c.lines)
    .filter((l) => l.lumps.length)
    .sort((a, b) => a.design.colourName.localeCompare(b.design.colourName) || a.part.sort - b.part.sort)
    .map((l) => ({ id: l.id, design: l.design.colourName, part: l.part.name, lumps: l.lumps.map((x) => ({ id: x.id, meters: x.meters.toString() })) }));
  return { pieces: job.pieces, lines };
}

/**
 * Moves a job to another jobber. An approved job goes back to Assigned, because the new jobber
 * has to receive the material before starting. With moveChallans, the fabric on the job's
 * challans moves too (each logged as its own challan transfer).
 */
export async function transferJob(input: unknown): Promise<{ error?: string }> {
  const me = await requirePerm("transfers", "write");
  if (me.role === "JOBBER") return { error: "Not allowed" };
  const parsed = jobTransferSchema.safeParse(input);
  if (!parsed.success) return { error: firstError(parsed.error) };
  const { jobWorkId, toJobberId, moveChallans, note, lumpIds, pieces } = parsed.data;

  const job = await db.jobWork.findFirst({
    where: { id: jobWorkId, deletedAt: null },
    include: { jobber: { select: { name: true } }, challans: { where: { deletedAt: null }, select: { id: true, no: true, jobberId: true } } },
  });
  if (!job) return { error: "Job not found" };
  if (!TRANSFERABLE.includes(job.status)) return { error: "Finished or sent-back jobs can't be transferred" };
  if (job.jobberId === toJobberId) return { error: "Pick a different jobber" };
  const to = await db.jobber.findFirst({ where: { id: toJobberId, deletedAt: null }, select: { name: true } });
  if (!to) return { error: "Jobber not found" };

  if (lumpIds.length) {
    const fabric = await getTransferFabric(job.id);
    const total = fabric?.lines.reduce((n, l) => n + l.lumps.length, 0) ?? 0;
    // Every lump picked is the whole job moving, as below.
    if (new Set(lumpIds).size < total) return splitJob(job, to.name, toJobberId, lumpIds, pieces ?? null, note ?? null, me.id);
  }

  const from = job.jobberId;
  const summary = [`${jobNo(job.no)} moved from ${job.jobber.name} to ${to.name}`, note].filter(Boolean).join(" · ");
  // Only challans still with the old jobber; ones already moved elsewhere stay where they are.
  const challans = moveChallans ? job.challans.filter((c) => c.jobberId === from) : [];
  const newStatus = job.status === "DRAFT" ? "DRAFT" : "ASSIGNED";

  try {
    await db.$transaction(async (tx) => {
      const r = await tx.jobWork.updateMany({ where: { id: job.id, jobberId: from, status: job.status }, data: { jobberId: toJobberId, status: newStatus } });
      if (r.count !== 1) throw new Error("stale");
      await tx.transfer.create({ data: { jobWorkId: job.id, fromJobberId: from, toJobberId, type: "JOB", createdById: me.id, note: summary } });
      await tx.jobStatusLog.create({ data: { jobWorkId: job.id, status: newStatus, userId: me.id, note: summary } });
      for (const c of challans) {
        await tx.challan.update({ where: { id: c.id }, data: { jobberId: toJobberId } });
        await tx.transfer.create({
          data: { challanId: c.id, fromJobberId: from, toJobberId, type: "FULL", createdById: me.id, note: `With job ${jobNo(job.no)}` },
        });
      }
    });
  } catch {
    return { error: "This job was just changed by someone else. Refresh and try again." };
  }

  if (newStatus !== "DRAFT") {
    const fabric = challans.length ? ` with ${challans.map((c) => challanNo(c.no)).join(", ")}` : "";
    after(() => Promise.all([
      pushToJobber(toJobberId, { title: `New job ${jobNo(job.no)}`, body: `${job.title}${fabric}`, url: "/jobs" }),
      pushToJobber(from, { title: `${jobNo(job.no)} moved`, body: `${job.title} now goes to another jobber`, url: "/jobs" }),
    ]));
  }
  revalidatePath("/transfers");
  revalidatePath("/jobs");
  return {};
}

/**
 * Part of a job's fabric to another jobber: the picked lumps leave this job for a new job of the
 * same catalogue (its own challan, linked back to this one), and this job keeps the rest and its status.
 * The new job starts as a draft if this one is, otherwise Assigned, so the new jobber confirms receipt.
 */
async function splitJob(
  job: { id: string; no: number; title: string; status: JobStatus; jobberId: string; catalogId: string | null; pieces: number | null; dueDate: Date | null; notes: string | null; jobber: { name: string } },
  toName: string,
  toJobberId: string,
  lumpIds: string[],
  pieces: number | null,
  note: string | null,
  userId: string,
): Promise<{ error?: string }> {
  if (job.pieces !== null && pieces !== null && pieces >= job.pieces) {
    return { error: `Pieces for the new job must be less than this job's ${job.pieces}. To move all of it, transfer the whole job.` };
  }
  const picked = new Set(lumpIds);
  const lines = await db.challanLine.findMany({
    where: { lumps: { some: { id: { in: lumpIds } } }, challan: { jobWorkId: job.id, jobberId: job.jobberId, deletedAt: null } },
    include: {
      lumps: { orderBy: { seq: "asc" }, select: { id: true, meters: true } },
      challan: { include: { photos: { orderBy: { sort: "asc" }, select: { url: true, publicId: true, sort: true } } } },
    },
  });
  const moving = lines.map((line) => ({ line, lumps: line.lumps.filter((x) => picked.has(x.id)) }));
  if (moving.reduce((n, m) => n + m.lumps.length, 0) !== picked.size) return { error: "A lump is no longer on this job. Reload and try again." };
  const src = lines[0].challan; // the new challan copies its details; older jobs may have several
  const meters = sumMeters(moving.flatMap((m) => m.lumps.map((x) => x.meters.toString())));
  const status = job.status === "DRAFT" ? "DRAFT" : "ASSIGNED";
  const what = `${picked.size} ${picked.size === 1 ? "lump" : "lumps"} (${meters} m)`;

  let newNo: number;
  try {
    newNo = await db.$transaction(async (tx) => {
      // Fails if the job was moved, changed status or had its pieces changed meanwhile.
      const r = await tx.jobWork.updateMany({
        where: { id: job.id, jobberId: job.jobberId, status: job.status, pieces: job.pieces },
        data: { pieces: job.pieces !== null && pieces !== null ? job.pieces - pieces : job.pieces },
      });
      if (r.count !== 1) throw new Error("stale");
      const created = await tx.jobWork.create({
        data: {
          title: job.title,
          jobberId: toJobberId,
          catalogId: job.catalogId,
          pieces,
          dueDate: job.dueDate,
          notes: job.notes,
          status,
          createdById: userId,
          challans: {
            create: {
              date: new Date(`${today()}T00:00:00Z`),
              createdById: userId,
              jobberId: toJobberId,
              catalogId: src.catalogId,
              fabricDetail: src.fabricDetail,
              remarks: src.remarks,
              parentChallanId: src.id,
              photos: { create: src.photos },
            },
          },
        },
        include: { challans: { select: { id: true } } },
      });
      const challanId = created.challans[0].id;
      for (const { line, lumps } of moving) {
        const newLine = await tx.challanLine.create({ data: { challanId, designId: line.designId, partId: line.partId } });
        // lineId in the filter guards against the same lumps being moved twice at once.
        const moved = await tx.lump.updateMany({ where: { id: { in: lumps.map((x) => x.id) }, lineId: line.id }, data: { lineId: newLine.id } });
        if (moved.count !== lumps.length) throw new Error("stale");
        if (lumps.length === line.lumps.length) await tx.challanLine.delete({ where: { id: line.id } });
      }
      const newJob = jobNo(created.no);
      const out = [`${what} moved to ${newJob} for ${toName}`, note].filter(Boolean).join(" · ");
      const into = [`Split from ${jobNo(job.no)} (${job.jobber.name}): ${what}`, note].filter(Boolean).join(" · ");
      await tx.transfer.create({ data: { jobWorkId: job.id, fromJobberId: job.jobberId, toJobberId, type: "PARTIAL", createdById: userId, note: out.slice(0, 500) } });
      await tx.jobStatusLog.create({ data: { jobWorkId: job.id, status: job.status, userId, note: out.slice(0, 500) } });
      await tx.jobStatusLog.create({ data: { jobWorkId: created.id, status, userId, note: into.slice(0, 500) } });
      return created.no;
    });
  } catch {
    return { error: "This job was just changed by someone else. Refresh and try again." };
  }

  if (status !== "DRAFT") {
    after(() => Promise.all([
      pushToJobber(toJobberId, { title: `New job ${jobNo(newNo)}`, body: `${job.title}: ${what}`, url: "/jobs" }),
      pushToJobber(job.jobberId, { title: `${jobNo(job.no)}: fabric moved`, body: `${what} now go to another jobber`, url: "/jobs" }),
    ]));
  }
  revalidatePath("/transfers");
  revalidatePath("/jobs");
  return {};
}
