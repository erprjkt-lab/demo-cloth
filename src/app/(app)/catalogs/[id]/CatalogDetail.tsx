"use client";

import { useState } from "react";
import { EditOutlined } from "@ant-design/icons";
import { Button, Card, Col, Descriptions, Image, Row, Table, Tabs, Tag } from "antd";
import { DataTable, Ledger, PageHeader } from "@/components/ui";
import { ChallanTable } from "@/components/ChallanTable";
import { JobCardPopup, type CardJob } from "../../jobs/JobCardPopup";
import type { ChallanRow } from "@/lib/rows";
import type { MasterOption } from "@/lib/masters";
import { SIZE_LABEL, SIZES, type HoldingCell } from "@/lib/validation";
import { CatalogDrawer, type CatalogInput } from "../CatalogDrawer";

/** Meters per part, keyed by part id. */
type Holding = { key: string; design: string; jobbers: string; cells: Record<string, HoldingCell>; total: string };
/** One job's photos. no: its JW number (the challan's, if it has no job); jobId opens its card. */
type JobPhotos = { id: string; no: string; jobId?: string; jobber: string; photos: string[] };

export function CatalogDetail({
  catalog: c,
  canModify,
  canOpenJob,
  role,
  types,
  allParts,
  parts,
  holdings,
  jobbers,
  challans,
  jobPhotos,
}: {
  catalog: CatalogInput & { designCount: number; totalPieces: number | null };
  canModify: boolean;
  /** Jobber names in the holdings open the job card (needs Job Work access). */
  canOpenJob: boolean;
  role: "ADMIN" | "STAFF" | "JOBBER";
  types: MasterOption[];
  /** Every part, for the edit drawer and the per-piece figures. */
  allParts: MasterOption[];
  /** Parts with fabric out (the holdings columns). */
  parts: { id: string; name: string }[];
  holdings: Holding[];
  jobbers: { jobber: string; meters: string }[];
  challans: ChallanRow[];
  jobPhotos: JobPhotos[];
}) {
  const [editing, setEditing] = useState<CatalogInput | undefined>();
  const [cardJobs, setCardJobs] = useState<CardJob[] | null>(null);
  const title = `${c.name} ${c.volume ?? ""}`.trim();
  // The catalogue's own photos, then the job cards' (captioned with the jobber, tagged with the job).
  const photos = [
    ...c.photos.map((p) => ({ url: p.url, caption: p.caption, job: undefined as JobPhotos | undefined })),
    ...jobPhotos.flatMap((r) => r.photos.map((url) => ({ url, caption: r.jobber, job: r }))),
  ];
  // A jobber's name in the holdings: opens the card of the job(s) that fabric went out on, view only.
  const jobberLink = (cell: HoldingCell) =>
    canOpenJob && cell.jobs?.length ? (
      <a
        role="button"
        title="Open the job"
        style={{ color: "#0369A1", textDecoration: "underline", textUnderlineOffset: 2 }}
        onClick={() => setCardJobs(cell.jobs!)}
      >
        {cell.jobber}
      </a>
    ) : (
      cell.jobber
    );

  return (
    <>
      <PageHeader
        title={title}
        breadcrumbs={[{ label: "Catalogues", href: "/catalogs" }, { label: title }]}
        actions={
          canModify && (
            <Button icon={<EditOutlined />} onClick={() => setEditing(c)}>
              Edit
            </Button>
          )
        }
      />

      <Row gutter={12} style={{ marginBottom: 12 }}>
        <Col xs={24} lg={photos.length ? 16 : 24}>
          <Card style={{ height: "100%" }}>
            <Descriptions
              size="small"
              column={{ xs: 1, sm: 2 }}
              items={[
                { label: "Type", children: c.typeName },
                { label: "Code", children: c.code ?? "—" },
                { label: "Fabric", children: c.fabric ?? "—" },
                {
                  label: "Pieces",
                  children:
                    c.piecesPerDesign === null || c.totalPieces === null ? (
                      "—"
                    ) : (
                      <Ledger>
                        {c.designCount} × {c.piecesPerDesign.toLocaleString("en-IN")} = {c.totalPieces.toLocaleString("en-IN")}
                      </Ledger>
                    ),
                },
                {
                  label: "Fabric per piece",
                  children: Object.keys(c.perPiece).length
                    ? allParts
                        .filter((p) => c.perPiece[p.id])
                        .map((p) => `${p.name} ${c.perPiece[p.id]} m`)
                        .join(" · ")
                    : "—",
                },
                {
                  label: "Designs",
                  span: "filled",
                  children: (
                    <span style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                      {c.designs.map((d) => (
                        <Tag key={d.id}>{d.colourName}</Tag>
                      ))}
                    </span>
                  ),
                },
              ]}
            />
            <Table
              style={{ marginTop: 12 }}
              size="small"
              bordered
              pagination={false}
              scroll={{ x: "max-content" }}
              rowKey={() => "ratio"}
              dataSource={[c.sizes]}
              columns={SIZES.map((s) => ({ title: SIZE_LABEL[s], dataIndex: s, align: "center" as const, render: (v) => v ?? 0 }))}
            />
          </Card>
        </Col>
        {photos.length > 0 && (
          <Col xs={24} lg={8}>
            {/* Equal squares, three to a row; design photos carry the design's name. Tap to see it whole.
                Two rows show; more photos scroll inside the box, so it never grows. Job photos carry their
                job number at the top left; loading="lazy" fetches a photo only as it scrolls near, so a
                catalogue with hundreds of jobs stays light. */}
            <Card style={{ height: "100%" }} title={`Photos (${photos.length})`}>
              <Image.PreviewGroup>
                <div
                  style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 10, maxWidth: 520, maxHeight: 262, overflowY: "auto", paddingRight: 4 }}
                >
                  {photos.map((p, i) => (
                    <figure key={`${i}:${p.url}`} style={{ margin: 0, minWidth: 0, position: "relative" }}>
                      {p.job &&
                        (canOpenJob && p.job.jobId ? (
                          <a role="button" title="Open the job" style={jobTag} onClick={() => setCardJobs([{ id: p.job!.jobId!, no: p.job!.no }])}>
                            {p.job.no}
                          </a>
                        ) : (
                          <span style={jobTag}>{p.job.no}</span>
                        ))}
                      <Image
                        src={p.url}
                        alt={p.caption ?? title}
                        loading="lazy"
                        width="100%"
                        style={{ aspectRatio: "1 / 1", objectFit: "cover", borderRadius: 8, background: "#F1F5F9", border: "1px solid #E2E8F0" }}
                      />
                      {photos.some((x) => x.caption) && (
                        <figcaption style={{ fontSize: 12, color: "#475569", marginTop: 4, textAlign: "center", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", minHeight: 18 }}>
                          {p.caption ?? ""}
                        </figcaption>
                      )}
                    </figure>
                  ))}
                </div>
              </Image.PreviewGroup>
            </Card>
          </Col>
        )}
      </Row>

      <Tabs
          items={[
            {
              key: "holdings",
              label: "By design & part",
              children: (
                <DataTable<Holding>
                  rowKey="key"
                  pagination={false}
                  data={holdings}
                  totalLabel="rows"
                  search={(h) => `${h.design} ${h.jobbers}`}
                  searchPlaceholder="Search design or jobber"
                  locale={{ emptyText: "No fabric given out for this catalogue yet" }}
                  columns={[
                    { title: "Design", dataIndex: "design" },
                    // Meters with who holds them: "388.00 (Apex apperql)"; one design row can name several jobbers.
                    ...parts.map((p) => ({
                      title: `${p.name} (m)`,
                      key: p.id,
                      align: "right" as const,
                      render: (_: unknown, h: Holding) => {
                        const c = h.cells[p.id];
                        return c ? (
                          <span style={{ whiteSpace: "nowrap" }}>
                            <Ledger>{c.m}</Ledger> <span style={{ color: "#475569" }}>({jobberLink(c)})</span>
                          </span>
                        ) : (
                          "—"
                        );
                      },
                    })),
                    { title: "Total (m)", dataIndex: "total", align: "right", render: (m) => <b><Ledger>{m}</Ledger></b> },
                  ]}
                  // Phone: the design, then one line per part it has out ("Top  105.00 m · Mukesh"), then the total.
                  mobileRow={(h) => (
                    <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                      <span style={{ fontSize: 16, fontWeight: 600 }}>{h.design}</span>
                      {parts
                        .filter((p) => h.cells[p.id])
                        .map((p) => (
                          <span key={p.id} style={{ fontSize: 14, color: "#334155" }}>
                            <b style={{ fontWeight: 700, color: "#0F172A" }}>{p.name}</b>{" "}
                            <span style={{ fontVariantNumeric: "tabular-nums" }}>{h.cells[p.id].m} m</span>{" "}
                            <span style={{ color: "#475569" }}>· {jobberLink(h.cells[p.id])}</span>
                          </span>
                        ))}
                      <span style={{ fontSize: 14, paddingTop: 4, borderTop: "1px dashed #E2E8F0" }}>
                        <b style={{ fontWeight: 700 }}>Total</b> <Ledger>{h.total} m</Ledger>
                      </span>
                    </div>
                  )}
                />
              ),
            },
            {
              key: "jobbers",
              label: `Jobbers holding it (${jobbers.length})`,
              children: (
                <DataTable
                  rowKey="jobber"
                  pagination={false}
                  totalLabel="jobbers"
                  data={jobbers}
                  columns={[
                    { title: "Jobber", dataIndex: "jobber" },
                    { title: "Meters", dataIndex: "meters", align: "right", render: (m) => <Ledger>{m}</Ledger> },
                  ]}
                />
              ),
            },
            { key: "challans", label: `Fabric sent (${challans.length})`, children: (
                <ChallanTable rows={challans} hide={["catalog"]} onOpenJob={canOpenJob ? (r) => setCardJobs([{ id: r.jobId!, no: r.job ?? r.no }]) : undefined} />
              ),
            },
          ]}
        />

      <CatalogDrawer catalog={editing} types={types} parts={allParts} onClose={() => setEditing(undefined)} />
      <JobCardPopup jobs={cardJobs} role={role} onClose={() => setCardJobs(null)} />
    </>
  );
}

/** The job number on a job photo: small, top left. */
const jobTag: React.CSSProperties = {
  position: "absolute",
  top: 4,
  left: 4,
  zIndex: 1,
  fontSize: 11,
  lineHeight: "16px",
  fontWeight: 600,
  padding: "0 5px",
  borderRadius: 4,
  color: "#fff",
  background: "rgba(15, 23, 42, 0.72)",
};
