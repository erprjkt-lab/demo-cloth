"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requirePerm, requireUser } from "@/lib/auth";
import { activeMasters } from "@/lib/masters";
import { can } from "@/lib/permissions";
import { catalogSchema, designNameSchema, firstError, masterSchema, photoSchema, SIZES } from "@/lib/validation";

type Result = { error?: string };

export async function saveCatalog(id: string | null, input: unknown): Promise<Result> {
  const me = await requirePerm("catalogs", id ? "modify" : "write");
  if (me.role === "JOBBER") return { error: "Not allowed" };
  const parsed = catalogSchema.safeParse(input);
  if (!parsed.success) return { error: firstError(parsed.error) };

  const { designs, sizes, perPiece, photos, ...rest } = parsed.data;
  const photoRows = photos.map((p, sort) => ({ url: p.url, publicId: p.publicId, sort }));
  const partIds = [...new Set(perPiece.map((p) => p.partId))];
  if (partIds.length !== perPiece.length) return { error: "A part is listed twice under fabric per piece" };
  if ((await db.masterItem.count({ where: { kind: "PART", id: { in: partIds } } })) !== partIds.length) return { error: "Unknown part under fabric per piece" };
  // A hidden type may stay on a catalogue that already has it, but can't be newly picked.
  const current = id ? await db.catalog.findFirst({ where: { id, deletedAt: null }, select: { typeId: true } }) : null;
  if (rest.typeId !== current?.typeId && !(await activeMasters("CATALOG_TYPE", [rest.typeId]))) return { error: "Pick a catalogue type from the list" };
  // Totals are always derived here, never taken from the client.
  const data = { ...rest, designCount: designs.length, totalPieces: rest.piecesPerDesign === null ? null : designs.length * rest.piecesPerDesign };
  const sizeRows = SIZES.map((size) => ({ size, qty: sizes[size] ?? 0 }));

  if (!id) {
    await db.catalog.create({
      data: {
        ...data,
        sizes: { create: sizeRows },
        perPiece: { create: perPiece },
        designs: { create: designs.map((d) => ({ colourName: d.colourName })) },
        photos: { create: photoRows },
      },
    });
    revalidatePath("/catalogs");
    return {};
  }

  const keep = designs.flatMap((d) => (d.id ? [d.id] : []));
  const used = await db.design.findFirst({ where: { catalogId: id, id: { notIn: keep }, lines: { some: {} } } });
  if (used) return { error: `Design "${used.colourName}" is used on jobs and can't be removed` };

  // ponytail: a removed photo stays in R2; add a cleanup job if storage gets tight.
  await db.$transaction([
    db.catalogPhoto.deleteMany({ where: { catalogId: id } }),
    db.catalog.update({ where: { id, deletedAt: null }, data }),
    db.design.deleteMany({ where: { catalogId: id, id: { notIn: keep } } }),
    ...designs
      .filter((d) => d.id)
      .map((d) => db.design.update({ where: { id: d.id, catalogId: id }, data: { colourName: d.colourName } })),
    db.design.createMany({ data: designs.filter((d) => !d.id).map((d) => ({ catalogId: id, colourName: d.colourName })) }),
    // A photo keeps its design only if that design is still on the catalogue.
    db.catalogPhoto.createMany({
      data: photoRows.map((p, i) => ({ ...p, catalogId: id, designId: keep.includes(photos[i].designId ?? "") ? photos[i].designId : null })),
    }),
    db.catalogPart.deleteMany({ where: { catalogId: id } }),
    db.catalogPart.createMany({ data: perPiece.map((p) => ({ catalogId: id, ...p })) }),
    ...sizeRows.map((s) =>
      db.catalogSize.upsert({
        where: { catalogId_size: { catalogId: id, size: s.size } },
        create: { catalogId: id, ...s },
        update: { qty: s.qty },
      }),
    ),
  ]);
  revalidatePath("/catalogs");
  return {};
}

/**
 * Adds a part to the Masters list from the catalogue form (anyone who can add or edit catalogues).
 * A part with the same name, ignoring case, is reused, and shown again if it was hidden.
 */
export async function addPart(name: unknown): Promise<Result & { part?: { id: string; name: string; isActive: boolean } }> {
  const me = await requireUser();
  if (me.role === "JOBBER" || !(can(me.perms, "catalogs", "write") || can(me.perms, "catalogs", "modify"))) return { error: "Not allowed" };
  const parsed = masterSchema.pick({ name: true }).safeParse({ name });
  if (!parsed.success) return { error: firstError(parsed.error) };

  const select = { id: true, name: true, isActive: true };
  const same = await db.masterItem.findFirst({ where: { kind: "PART", name: { equals: parsed.data.name, mode: "insensitive" } }, select });
  if (same) {
    const part = same.isActive ? same : await db.masterItem.update({ where: { id: same.id }, data: { isActive: true }, select });
    return { part };
  }
  const last = await db.masterItem.aggregate({ where: { kind: "PART" }, _max: { sort: true } });
  const part = await db.masterItem.create({ data: { kind: "PART", name: parsed.data.name, sort: (last._max.sort ?? -1) + 1 }, select });
  revalidatePath("/admin/masters");
  return { part };
}

/** Dispatch a finished catalogue (moves it to the Dispatched tab), or move it back. */
export async function setCatalogDispatched(id: string, dispatched: boolean): Promise<Result> {
  await requirePerm("catalogs", "modify");
  const r = await db.catalog.updateMany({ where: { id, deletedAt: null }, data: { dispatchedAt: dispatched ? new Date() : null } });
  if (r.count !== 1) return { error: "Catalogue not found" };
  revalidatePath("/catalogs");
  revalidatePath("/catalogs/dispatched");
  revalidatePath("/jobs/new");
  return {};
}

/**
 * Adds a design colour to a catalogue from the job form, keeping the catalogue's design count and
 * total pieces in step (as saving the catalogue does). The same name, ignoring case, is reused.
 * An optional photo is added to the catalogue's photos, tagged with the design.
 */
export async function addDesign(
  catalogId: string,
  colourName: unknown,
  photo?: unknown,
): Promise<Result & { design?: { id: string; colourName: string } }> {
  const me = await requirePerm("catalogs", "modify");
  if (me.role === "JOBBER") return { error: "Not allowed" };
  const parsed = designNameSchema.safeParse(colourName);
  if (!parsed.success) return { error: firstError(parsed.error) };
  const name = parsed.data;
  const pic = photoSchema.nullish().safeParse(photo);
  if (!pic.success) return { error: "Photo upload looks broken. Remove it and try again." };

  const catalog = await db.catalog.findFirst({ where: { id: catalogId, deletedAt: null }, select: { piecesPerDesign: true } });
  if (!catalog) return { error: "Catalogue not found" };

  const design = await db.$transaction(async (tx) => {
    const select = { id: true, colourName: true };
    let d = await tx.design.findFirst({ where: { catalogId, colourName: { equals: name, mode: "insensitive" } }, select });
    if (!d) {
      d = await tx.design.create({ data: { catalogId, colourName: name }, select });
      const designCount = await tx.design.count({ where: { catalogId } });
      await tx.catalog.update({
        where: { id: catalogId },
        data: { designCount, totalPieces: catalog.piecesPerDesign === null ? null : designCount * catalog.piecesPerDesign },
      });
    }
    if (pic.data) {
      const last = await tx.catalogPhoto.aggregate({ where: { catalogId }, _max: { sort: true } });
      await tx.catalogPhoto.create({ data: { catalogId, designId: d.id, ...pic.data, sort: (last._max.sort ?? -1) + 1 } });
    }
    return d;
  });
  revalidatePath("/catalogs");
  revalidatePath(`/catalogs/${catalogId}`);
  return { design };
}

export async function deleteCatalog(id: string): Promise<Result> {
  await requirePerm("catalogs", "delete");
  await db.catalog.update({ where: { id }, data: { deletedAt: new Date() } });
  revalidatePath("/catalogs");
  return {};
}
