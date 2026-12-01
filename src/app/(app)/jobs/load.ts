import { db } from "@/lib/db";
import { jobScope, requirePerm } from "@/lib/auth";
import { QC_ISSUE_LABEL, piecesDue } from "@/lib/jobs";
import { getMasters } from "@/lib/masters";
import { can } from "@/lib/permissions";

/** Everything JobsClient needs: the job list, or just one job (its details page). */
export async function loadJobs(onlyId?: string) {
  const me = await requirePerm("jobs");
  const office = me.role !== "JOBBER";

  // ponytail: newest 500 jobs; move filtering to the server once there are more.
  const jobs = await db.jobWork.findMany({
      where: { deletedAt: null, ...jobScope(me), ...(onlyId ? { id: onlyId } : {}) },
      orderBy: { no: "desc" },
      take: 500,
      include: {
        jobber: { select: { name: true } },
        catalog: { select: { name: true, volume: true } },
        _count: { select: { challans: { where: { deletedAt: null } } } },
        qcs: {
          orderBy: { createdAt: "desc" },
          select: { result: true, receivedPieces: true, missingPieces: true, rejectedPieces: true, issues: { select: { type: true, qty: true, note: true, resolvedAt: true } } },
        },
      },
    });

  return {
      role: me.role,
      perms: me.perms.jobs ?? [],
      canTransfer: office && can(me.perms, "transfers", "write"),
      rows: jobs.map((j) => {
        // Earlier QC rounds (before a rework): what they accepted counts towards "received".
        const [last, ...older] = j.qcs;
        const acceptedBefore = older.reduce((s, q) => s + (q.receivedPieces ?? 0) - (q.rejectedPieces ?? 0), 0);
        return {
        id: j.id,
        no: j.no,
        title: j.title,
        jobberId: j.jobberId,
        jobber: j.jobber.name,
        catalogId: j.catalogId,
        catalog: j.catalog ? `${j.catalog.name} ${j.catalog.volume ?? ""}`.trim() : null,
        pieces: j.pieces,
        due: piecesDue(j.pieces, last),
        dueDate: j.dueDate?.toISOString().slice(0, 10) ?? null,
        notes: j.notes,
        status: j.status,
        challans: j._count.challans,
        lastQc: j.qcs[0]?.result ?? null,
        // From the latest QC: what came back, what failed, what never arrived.
        received: last?.receivedPieces != null ? last.receivedPieces + acceptedBefore : null,
        rejected: j.qcs[0]?.rejectedPieces ?? null,
        notReceived: j.qcs[0]?.missingPieces ?? null,
        openIssues: j.qcs.reduce((n, q) => n + q.issues.filter((i) => !i.resolvedAt).length, 0),
        // Sent back for rework: what the jobber has to fix, in one line ("10 missing, 5 loose stitching").
        fix:
          j.qcs[0]?.result === "REWORK" && j.status !== "COMPLETED"
            ? j.qcs[0].issues.map((i) => [i.qty, (i.note || QC_ISSUE_LABEL[i.type]).toLowerCase()].filter(Boolean).join(" ")).join(", ") || null
            : null,
        updatedAt: j.updatedAt,
        };
      }),
  };
}

/**
 * The job form's dropdowns: jobbers, catalogues still in work (plus `keepCatalogId`, the job's own,
 * even once dispatched or deleted) and the garment parts.
 */
export async function loadJobFormOptions(keepCatalogId?: string | null) {
  const [jobbers, catalogs, parts] = await Promise.all([
    db.jobber.findMany({ where: { deletedAt: null }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    db.catalog.findMany({
      where: { OR: [{ deletedAt: null, dispatchedAt: null }, ...(keepCatalogId ? [{ id: keepCatalogId }] : [])] },
      orderBy: { updatedAt: "desc" },
      select: {
        id: true,
        name: true,
        volume: true,
        fabric: true,
        perPiece: { select: { partId: true, meters: true } },
        designs: { orderBy: { colourName: "asc" }, select: { id: true, colourName: true } },
      },
    }),
    getMasters("PART"),
  ]);
  return {
    jobbers,
    catalogs: catalogs.map(({ perPiece, ...c }) => ({ ...c, perPiece: Object.fromEntries(perPiece.map((p) => [p.partId, p.meters.toString()])) })),
    parts,
  };
}
