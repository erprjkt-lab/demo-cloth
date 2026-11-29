import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { jobScope, requirePerm } from "@/lib/auth";
import { BRAND } from "@/components/Brand";
import { challanNo, fmtDate } from "@/lib/format";
import { jobNo } from "@/lib/jobs";
import { sumMeters } from "@/lib/validation";
import { PrintBar } from "./PrintBar";

export const metadata = { title: "Challan" };

/**
 * The job's delivery challan on A4, outside the app shell so it prints clean. "Save as PDF" in the
 * print dialog is the download; ?print=1 opens that dialog straight away (after "Approve & download").
 */
export default async function ChallanPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ print?: string }> }) {
  const me = await requirePerm("jobs");
  const [{ id }, { print }] = await Promise.all([params, searchParams]);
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
  if (!job) notFound();
  const catalog = job.catalog ? `${job.catalog.name} ${job.catalog.volume ?? ""}`.trim() : "—";
  const j = job.jobber;

  return (
    <main className="challan">
      <style>{`
        body { background: #F1F5F9; }
        .challan { max-width: 794px; margin: 24px auto; background: #fff; padding: 36px 40px; color: #0F172A; font-size: 13px; box-shadow: 0 1px 3px rgba(15,23,42,.08); }
        .challan h1 { margin: 0; font-size: 22px; }
        .challan table { width: 100%; border-collapse: collapse; }
        .challan th, .challan td { border: 1px solid #CBD5E1; padding: 6px 8px; text-align: left; vertical-align: top; }
        .challan th { background: #F8FAFC; font-weight: 600; }
        .challan .num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
        .challan .muted { color: #475569; }
        .challan .sheet + .sheet { break-before: page; margin-top: 40px; }
        @media print {
          @page { size: A4; margin: 12mm; }
          body { background: #fff; }
          .challan { margin: 0; padding: 0; box-shadow: none; max-width: none; }
          .no-print { display: none !important; }
        }
      `}</style>
      <PrintBar autoPrint={print === "1"} backHref={`/jobs?view=${job.id}`} />

      {job.challans.length === 0 && <p>No fabric is recorded on {jobNo(job.no)}, so there is no challan to print.</p>}
      {job.challans.map((c) => {
        const lines = [...c.lines].sort((a, b) => a.design.colourName.localeCompare(b.design.colourName) || a.part.sort - b.part.sort);
        const all = lines.flatMap((l) => l.lumps.map((x) => x.meters.toString()));
        return (
          <section key={c.id} className="sheet">
            <header style={{ display: "flex", justifyContent: "space-between", gap: 16, borderBottom: "2px solid #0F172A", paddingBottom: 12, marginBottom: 16 }}>
              <div>
                <h1>
                  {BRAND.name} {BRAND.accent}
                </h1>
                <div className="muted">Job work delivery challan</div>
              </div>
              <table style={{ width: "auto" }}>
                <tbody>
                  {[
                    ["Challan no", challanNo(c.no)],
                    ["Job no", jobNo(job.no)],
                    ["Date", fmtDate(c.date)],
                  ].map(([k, v]) => (
                    <tr key={k}>
                      <th>{k}</th>
                      <td className="num">{v}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </header>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16, marginBottom: 16 }}>
              <div>
                <div className="muted">To (jobber)</div>
                <div style={{ fontSize: 15, fontWeight: 700 }}>{j.name}</div>
                {j.ownerName && <div>{j.ownerName}</div>}
                {j.address && <div style={{ whiteSpace: "pre-line" }}>{j.address}</div>}
                <div>Mobile: {[j.mobile1, j.mobile2].filter(Boolean).join(", ")}</div>
                {j.gstNo && <div>GST no: {j.gstNo}</div>}
              </div>
              <div>
                <div className="muted">Work</div>
                <div>
                  Catalogue: <b>{catalog}</b>
                </div>
                {c.fabricDetail && <div>Fabric: {c.fabricDetail}</div>}
                {job.pieces && <div>Pieces to make: {job.pieces.toLocaleString("en-IN")}</div>}
                {job.dueDate && <div>Due: {fmtDate(job.dueDate)}</div>}
              </div>
            </div>

            <table>
              <thead>
                <tr>
                  <th style={{ width: 28 }}>#</th>
                  <th>Design colour</th>
                  <th>Part</th>
                  <th>Lumps (m)</th>
                  <th className="num">Lumps</th>
                  <th className="num">Meters</th>
                </tr>
              </thead>
              <tbody>
                {lines.map((l, i) => {
                  const m = l.lumps.map((x) => x.meters.toString());
                  return (
                    <tr key={l.id}>
                      <td>{i + 1}</td>
                      <td>{l.design.colourName}</td>
                      <td>{l.part.name}</td>
                      <td style={{ fontVariantNumeric: "tabular-nums" }}>{m.join(", ")}</td>
                      <td className="num">{m.length}</td>
                      <td className="num">{sumMeters(m)}</td>
                    </tr>
                  );
                })}
                <tr>
                  <th colSpan={4} style={{ textAlign: "right" }}>
                    Total
                  </th>
                  <th className="num">{all.length}</th>
                  <th className="num">{sumMeters(all)} m</th>
                </tr>
              </tbody>
            </table>

            {(c.remarks || job.notes) && (
              <p style={{ marginTop: 12 }}>
                <span className="muted">Remarks: </span>
                {c.remarks || job.notes}
              </p>
            )}

            <footer style={{ display: "flex", justifyContent: "space-between", marginTop: 64 }}>
              <div style={{ borderTop: "1px solid #0F172A", paddingTop: 6, minWidth: 200 }}>Issued by: {c.createdBy.name}</div>
              <div style={{ borderTop: "1px solid #0F172A", paddingTop: 6, minWidth: 200, textAlign: "right" }}>Received by: {j.name}</div>
            </footer>
          </section>
        );
      })}
    </main>
  );
}
