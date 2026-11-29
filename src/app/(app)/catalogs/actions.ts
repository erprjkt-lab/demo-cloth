"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requirePerm, requireUser } from "@/lib/auth";
import { activeMasters } from "@/lib/masters";
import { can } from "@/lib/permissions";
import { catalogSchema, firstError, masterSchema, SIZES } from "@/lib/validation";

type Result = { error?: string };

export async function saveCatalog(id: string | null, input: unknown): Promise<Result> {
  const me = await requirePerm("catalogs", id ? "modify" : "write");
  if (me.role === "JOBBER") return { error: "Not allowed" };
  const parsed = catalogSchema.safeParse(input);
  if (!parsed.success) return { error: firstError(parsed.error) };

  const { designs, sizes, perPiece, ...rest } = parsed.data;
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
      },
    });
    revalidatePath("/catalogs");
    return {};
  }

  const keep = designs.flatMap((d) => (d.id ? [d.id] : []));
  const used = await db.design.findFirst({ where: { catalogId: id, id: { notIn: keep }, lines: { some: {} } } });
  if (used) return { error: `Design "${used.colourName}" is used on jobs and can't be removed` };

  // ponytail: a replaced photo stays in Cloudinary; add a cleanup job if storage gets tight.
  await db.$transaction([
    db.catalog.update({ where: { id, deletedAt: null }, data }),
    db.design.deleteMany({ where: { catalogId: id, id: { notIn: keep } } }),
    ...designs
      .filter((d) => d.id)
      .map((d) => db.design.update({ where: { id: d.id, catalogId: id }, data: { colourName: d.colourName } })),
    db.design.createMany({ data: designs.filter((d) => !d.id).map((d) => ({ catalogId: id, colourName: d.colourName })) }),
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

export async function deleteCatalog(id: string): Promise<Result> {
  await requirePerm("catalogs", "delete");
  await db.catalog.update({ where: { id }, data: { deletedAt: new Date() } });
  revalidatePath("/catalogs");
  return {};
}
