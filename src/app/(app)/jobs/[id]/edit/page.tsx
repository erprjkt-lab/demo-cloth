import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requirePerm } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { JobForm } from "../../JobForm";
import { loadJobFormOptions } from "../../load";

const iso = (d: Date | null | undefined) => d?.toISOString().slice(0, 10) ?? null;

/** Edit a job: the New job form filled in with the job and its fabric. */
export default async function EditJobPage({ params }: { params: Promise<{ id: string }> }) {
  const me = await requirePerm("jobs", "modify");
  if (me.role === "JOBBER") notFound();
  const { id } = await params;
  const job = await db.jobWork.findFirst({
    where: { id, deletedAt: null },
    select: {
      id: true,
      no: true,
      status: true,
      jobberId: true,
      catalogId: true,
      pieces: true,
      dueDate: true,
      notes: true,
      challans: {
        where: { deletedAt: null },
        orderBy: { no: "asc" },
        take: 1,
        select: {
          date: true,
          fabricDetail: true,
          designPhotoUrl: true,
          designPhotoId: true,
          lines: { orderBy: { id: "asc" }, select: { designId: true, partId: true, lumps: { orderBy: { seq: "asc" }, select: { meters: true } } } },
        },
      },
    },
  });
  if (!job) notFound();
  const c = job.challans[0];

  return (
    <JobForm
      {...await loadJobFormOptions(job.catalogId)}
      canApprove={can(me.perms, "jobs", "approve")}
      canAddJobber={false}
      canAddCatalog={can(me.perms, "catalogs", "write")}
      canAddDesign={can(me.perms, "catalogs", "modify")}
      job={{
        id: job.id,
        no: job.no,
        status: job.status,
        jobberId: job.jobberId,
        catalogId: job.catalogId,
        pieces: job.pieces,
        dueDate: iso(job.dueDate),
        notes: job.notes ?? "",
        date: iso(c?.date),
        fabricDetail: c?.fabricDetail ?? "",
        photo: c?.designPhotoUrl ? { url: c.designPhotoUrl, publicId: c.designPhotoId ?? "" } : null,
        lines: (c?.lines ?? []).map((l) => ({ designId: l.designId, partId: l.partId, lumps: l.lumps.map((x) => x.meters.toString()) })),
      }}
    />
  );
}
