import { getUser, jobScope } from "@/lib/auth";
import { db } from "@/lib/db";
import { challanPdf } from "@/lib/challan-pdf";
import { jobNo } from "@/lib/jobs";
import { can } from "@/lib/permissions";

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
          lines: {
            include: { design: { select: { colourName: true } }, part: { select: { name: true, sort: true } }, lumps: { orderBy: { seq: "asc" }, select: { meters: true } } },
          },
        },
      },
    },
  });
  if (!job) return new Response("Job not found", { status: 404 });
  if (!job.challans.length) return new Response("No fabric on this job, so there is no challan", { status: 404 });

  const bytes = await challanPdf({
    no: job.no,
    pieces: job.pieces,
    dueDate: job.dueDate,
    notes: job.notes,
    catalog: job.catalog ? `${job.catalog.name} ${job.catalog.volume ?? ""}`.trim() : "-",
    jobber: job.jobber,
    challans: job.challans.map((c) => ({
      no: c.no,
      date: c.date,
      fabricDetail: c.fabricDetail,
      remarks: c.remarks,
      createdBy: c.createdBy.name,
      lines: c.lines.map((l) => ({ design: l.design.colourName, part: l.part.name, partSort: l.part.sort, lumps: l.lumps.map((x) => x.meters.toString()) })),
    })),
  }, { printed });
  const name = `${jobNo(job.no)}-challan${printed ? "-printed-paper" : ""}.pdf`;
  return new Response(new Uint8Array(bytes), {
    // inline: opened in a tab it shows in the PDF viewer; the download buttons save it under this name anyway.
    headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${name}"`, "Cache-Control": "no-store" },
  });
}
