import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requirePerm } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { jobNo } from "@/lib/jobs";
import { challanNo } from "@/lib/format";
import { challanRowInclude, toChallanRow } from "@/lib/rows";
import { getMasters } from "@/lib/masters";
import { groupHoldings, sumMeters } from "@/lib/validation";
import { CatalogDetail } from "./CatalogDetail";

export default async function CatalogPage({ params }: { params: Promise<{ id: string }> }) {
  const me = await requirePerm("catalogs");
  const { id } = await params;
  const [c, types, allParts] = await Promise.all([
    db.catalog.findFirst({
      where: { id, deletedAt: null },
      include: {
        type: { select: { name: true } },
        sizes: true,
        perPiece: true,
        designs: { orderBy: { colourName: "asc" }, select: { id: true, colourName: true } },
        photos: { orderBy: { sort: "asc" }, select: { url: true, publicId: true, designId: true, design: { select: { colourName: true } } } },
        challans: { where: { deletedAt: null }, orderBy: { no: "desc" }, include: { ...challanRowInclude, photos: { orderBy: { sort: "asc" }, select: { url: true } } } },
      },
    }),
    getMasters("CATALOG_TYPE"),
    getMasters("PART"),
  ]);
  if (!c) notFound();

  // Who holds what: one row per design × jobber, meters per part (keyed by part id), and the jobs it went out on.
  type Job = { id: string; no: string };
  const holdings = new Map<string, { designId: string; design: string; jobber: string; meters: Record<string, string[]>; jobs: Record<string, Job[]> }>();
  const byJobber = new Map<string, string[]>();
  for (const ch of c.challans) {
    for (const l of ch.lines) {
      const design = c.designs.find((d) => d.id === l.designId)?.colourName ?? "?";
      const key = `${l.designId}:${ch.jobberId}`;
      const row = holdings.get(key) ?? { designId: l.designId, design, jobber: ch.jobber.name, meters: {}, jobs: {} };
      const meters = l.lumps.map((x) => x.meters.toString());
      (row.meters[l.partId] ??= []).push(...meters);
      // Its job card opens from the cell, unless the job was deleted.
      if (ch.jobWork && !ch.jobWork.deletedAt) {
        const list = (row.jobs[l.partId] ??= []);
        if (!list.some((j) => j.id === ch.jobWork!.id)) list.push({ id: ch.jobWork.id, no: jobNo(ch.jobWork.no) });
      }
      holdings.set(key, row);
      byJobber.set(ch.jobber.name, [...(byJobber.get(ch.jobber.name) ?? []), ...meters]);
    }
  }
  // The job cards' photos, one row per job (newest first); a job deleted since is left out.
  const jobPhotos = c.challans
    .filter((ch) => ch.photos.length && !ch.jobWork?.deletedAt)
    .map((ch) => ({
      id: ch.id,
      no: ch.jobWork ? jobNo(ch.jobWork.no) : challanNo(ch.no),
      jobId: ch.jobWork?.id,
      jobber: ch.jobber.name,
      photos: ch.photos.map((p) => p.url),
    }));
  // Columns: only parts with fabric out, in Masters order.
  const parts = allParts.filter((p) => [...holdings.values()].some((h) => h.meters[p.id]));

  return (
    <CatalogDetail
      canModify={can(me.perms, "catalogs", "modify")}
      canOpenJob={can(me.perms, "jobs")}
      role={me.role}
      catalog={{
        id: c.id,
        name: c.name,
        volume: c.volume,
        code: c.code,
        fabric: c.fabric,
        typeId: c.typeId,
        typeName: c.type.name,
        piecesPerDesign: c.piecesPerDesign,
        designCount: c.designCount,
        totalPieces: c.totalPieces,
        designs: c.designs,
        sizes: Object.fromEntries(c.sizes.map((s) => [s.size, s.qty])),
        perPiece: Object.fromEntries(c.perPiece.map((p) => [p.partId, p.meters.toNumber()])),
        photos: c.photos.map((p) => ({ url: p.url, publicId: p.publicId, designId: p.designId, caption: p.design?.colourName })),
      }}
      types={types}
      allParts={allParts}
      parts={parts.map((p) => ({ id: p.id, name: p.name }))}
      holdings={groupHoldings([...holdings.values()])}
      jobbers={[...byJobber].map(([jobber, m]) => ({ jobber, meters: sumMeters(m) }))}
      challans={c.challans.map(toChallanRow)}
      jobPhotos={jobPhotos}
    />
  );
}
