import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requirePerm } from "@/lib/auth";
import { getMasters } from "@/lib/masters";
import { can } from "@/lib/permissions";
import { JobForm } from "../JobForm";

export default async function NewJobPage() {
  const me = await requirePerm("jobs", "write");
  if (me.role === "JOBBER") notFound();

  const [jobbers, catalogs, parts] = await Promise.all([
    db.jobber.findMany({ where: { deletedAt: null }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    db.catalog.findMany({
      where: { deletedAt: null, dispatchedAt: null },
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

  return (
    <JobForm
      jobbers={jobbers}
      catalogs={catalogs.map(({ perPiece, ...c }) => ({ ...c, perPiece: Object.fromEntries(perPiece.map((p) => [p.partId, p.meters.toString()])) }))}
      parts={parts}
      canApprove={can(me.perms, "jobs", "approve")}
      canAddJobber={can(me.perms, "jobbers", "write")}
      canAddCatalog={can(me.perms, "catalogs", "write")}
      canAddDesign={can(me.perms, "catalogs", "modify")}
    />
  );
}
