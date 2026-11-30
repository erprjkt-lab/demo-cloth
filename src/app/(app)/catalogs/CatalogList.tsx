import { db } from "@/lib/db";
import { requirePerm } from "@/lib/auth";
import { getMasters } from "@/lib/masters";
import { can } from "@/lib/permissions";
import { CatalogsClient } from "./CatalogsClient";

/** Catalogues in work (/catalogs) or dispatched (/catalogs/dispatched, its own sidebar item). */
export async function CatalogList({ dispatched }: { dispatched: boolean }) {
  const me = await requirePerm("catalogs");
  const [catalogs, types, parts] = await Promise.all([
    db.catalog.findMany({
      where: { deletedAt: null, dispatchedAt: dispatched ? { not: null } : null },
      orderBy: dispatched ? { dispatchedAt: "desc" } : { updatedAt: "desc" },
      include: {
        type: { select: { name: true } },
        sizes: true,
        perPiece: true,
        designs: { orderBy: { colourName: "asc" }, select: { id: true, colourName: true } },
        photos: { orderBy: { sort: "asc" }, select: { url: true, publicId: true, designId: true, design: { select: { colourName: true } } } },
      },
    }),
    getMasters("CATALOG_TYPE"),
    getMasters("PART"),
  ]);

  return (
    <CatalogsClient
      dispatched={dispatched}
      canWrite={can(me.perms, "catalogs", "write")}
      canModify={can(me.perms, "catalogs", "modify")}
      canDelete={can(me.perms, "catalogs", "delete")}
      types={types}
      parts={parts}
      rows={catalogs.map((c) => ({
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
        updatedAt: c.updatedAt,
        dispatchedAt: c.dispatchedAt,
      }))}
    />
  );
}
