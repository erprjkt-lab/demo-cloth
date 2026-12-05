import { getUser, jobScope } from "@/lib/auth";
import { db } from "@/lib/db";
import { challanPdf } from "@/lib/challan-pdf";
import { jobNo } from "@/lib/jobs";
import { can } from "@/lib/permissions";
import { getPhoto, isPhotoKey } from "@/lib/r2";

// The job's delivery challan as an A4 PDF (drawn by lib/challan-pdf.ts).
// ?paper=printed: for the pre-printed letterhead pad (no header, top 4 inches left blank).
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const printed = new URL(req.url).searchParams.get("paper") === "printed";
  const me = await getUser();
  if (!me || !can(me.perms, "jobs")) return new Response("Not allowed", { status: 403 });
  const { id } = await params;
  const job = await db.jobWork.findFirst({
    where: { id, deletedAt: null, ...jobScope(me) },
    include: {
      jobber: true,
      catalog: { select: { name: true, volume: true } },
      challans: {
        where: { deletedAt: null },
        orderBy: { no: "asc" },
        include: {
          createdBy: { select: { name: true } },
          photos: { orderBy: { sort: "asc" }, select: { url: true } },
          lines: {
            include: { design: { select: { colourName: true } }, part: { select: { name: true, sort: true } }, lumps: { orderBy: { seq: "asc" }, select: { meters: true } } },
          },
        },
      },
    },
  });
  if (!job) return new Response("Job not found", { status: 404 });
  if (!job.challans.length) return new Response("No fabric on this job, so there is no challan", { status: 404 });

  // The design photos print at the foot of the challan. One that can't be loaded is left out, not the challan.
  const photos = await Promise.all(
    job.challans.map(async (c) => {
      const keys = c.photos.map((p) => p.url.replace(/^\/photos\//, "")).filter(isPhotoKey);
      return (await Promise.all(keys.map(getPhoto))).filter((b): b is Uint8Array => !!b);
    }),
  );
  const bytes = await challanPdf({
    no: job.no,
    pieces: job.pieces,
    dueDate: job.dueDate,
    notes: job.notes,
    catalog: job.catalog ? `${job.catalog.name} ${job.catalog.volume ?? ""}`.trim() : "-",
    jobber: job.jobber,
    challans: job.challans.map((c, i) => ({
      no: c.no,
      date: c.date,
      fabricDetail: c.fabricDetail,
      remarks: c.remarks,
      createdBy: c.createdBy.name,
      photos: photos[i],
      lines: c.lines.map((l) => ({ design: l.design.colourName, part: l.part.name, partSort: l.part.sort, lumps: l.lumps.map((x) => x.meters.toString()) })),
    })),
  }, { printed });
  const name = `${jobNo(job.no)}-challan${printed ? "-printed-paper" : ""}.pdf`;
  return new Response(new Uint8Array(bytes), {
    // inline: opened in a tab it shows in the PDF viewer; the download buttons save it under this name anyway.
    headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${name}"`, "Cache-Control": "no-store" },
  });
}
