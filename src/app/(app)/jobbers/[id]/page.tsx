import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requirePerm } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { challanRowInclude, toChallanRow } from "@/lib/rows";
import { sumMeters } from "@/lib/validation";
import { JobberDetail } from "./JobberDetail";

export default async function JobberPage({ params }: { params: Promise<{ id: string }> }) {
  const me = await requirePerm("jobbers");
  const { id } = await params;
  const jobber = await db.jobber.findFirst({
    where: { id, deletedAt: null },
    include: {
      users: { orderBy: { createdAt: "asc" }, take: 1, select: { username: true } },
      challans: { where: { deletedAt: null }, orderBy: { no: "desc" }, include: challanRowInclude },
      jobs: {
        where: { deletedAt: null },
        orderBy: { no: "desc" },
        include: {
          catalog: { select: { name: true, volume: true } },
          qcs: { orderBy: { createdAt: "desc" }, take: 1, select: { receivedPieces: true } },
          // What the job is: the parts given out and their meters (Top 200 m, Pant 100 m).
          challans: {
            where: { deletedAt: null },
            select: { date: true, lines: { select: { part: { select: { name: true, sort: true } }, lumps: { select: { meters: true } } } } },
          },
        },
      },
    },
  });
  if (!jobber) notFound();

  const challans = jobber.challans.map(toChallanRow);
  // Meters and challan count per catalogue, from the challans already loaded.
  const history = new Map<string, { id: string; catalog: string; challans: number; meters: string[] }>();
  for (const c of challans) {
    const h = history.get(c.catalogId) ?? { id: c.catalogId, catalog: c.catalog, challans: 0, meters: [] };
    h.challans++;
    h.meters.push(c.meters);
    history.set(c.catalogId, h);
  }

  const { id: jobberId, name, ownerName, gstNo, mobile1, mobile2, address, jobs, users } = jobber;
  return (
    <JobberDetail
      jobber={{ id: jobberId, name, ownerName, gstNo, mobile1, mobile2, address, username: users[0]?.username ?? null }}
      canModify={can(me.perms, "jobbers", "modify")}
      challans={challans}
      catalogs={[...history.values()].map((h) => ({ ...h, meters: sumMeters(h.meters) }))}
      jobs={jobs.map((j) => ({
        id: j.id,
        no: j.no,
        date: j.challans[0]?.date ?? j.createdAt, // the Date on the job form (also on the challan)
        catalog: j.catalog ? `${j.catalog.name} ${j.catalog.volume ?? ""}`.trim() : null,
        pieces: j.pieces,
        status: j.status,
        received: j.qcs[0]?.receivedPieces ?? null,
        work: workOf(j.challans.flatMap((c) => c.lines)),
      }))}
    />
  );
}

/** Meters per part across a job's fabric lines, in Masters order: [{ part: "Top", meters: "200.00" }, …]. */
function workOf(lines: { part: { name: string; sort: number }; lumps: { meters: { toString(): string } }[] }[]) {
  const byPart = new Map<string, { sort: number; meters: string[] }>();
  for (const l of lines) {
    const p = byPart.get(l.part.name) ?? { sort: l.part.sort, meters: [] };
    p.meters.push(...l.lumps.map((x) => x.meters.toString()));
    byPart.set(l.part.name, p);
  }
  return [...byPart].sort((a, b) => a[1].sort - b[1].sort).map(([part, p]) => ({ part, meters: sumMeters(p.meters) }));
}
