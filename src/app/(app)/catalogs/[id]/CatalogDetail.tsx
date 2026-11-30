"use client";

import { useState } from "react";
import { EditOutlined } from "@ant-design/icons";
import { Button, Card, Col, Descriptions, Image, Row, Table, Tabs, Tag } from "antd";
import { DataTable, Ledger, PageHeader } from "@/components/ui";
import { ChallanTable } from "@/components/ChallanTable";
import type { ChallanRow } from "@/lib/rows";
import type { MasterOption } from "@/lib/masters";
import { SIZE_LABEL, SIZES, type HoldingCell } from "@/lib/validation";
import { CatalogDrawer, type CatalogInput } from "../CatalogDrawer";

/** Meters per part, keyed by part id. */
type Holding = { key: string; design: string; jobbers: string; cells: Record<string, HoldingCell>; total: string };

export function CatalogDetail({
  catalog: c,
  canModify,
  types,
  allParts,
  parts,
  holdings,
  jobbers,
  challans,
}: {
  catalog: CatalogInput & { designCount: number; totalPieces: number | null };
  canModify: boolean;
  types: MasterOption[];
  /** Every part, for the edit drawer and the per-piece figures. */
  allParts: MasterOption[];
  /** Parts with fabric out (the holdings columns). */
  parts: { id: string; name: string }[];
  holdings: Holding[];
  jobbers: { jobber: string; meters: string }[];
  challans: ChallanRow[];
}) {
  const [editing, setEditing] = useState<CatalogInput | undefined>();
  const title = `${c.name} ${c.volume ?? ""}`.trim();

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
        <Col xs={24} lg={c.photos.length ? 16 : 24}>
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
        {c.photos.length > 0 && (
          <Col xs={24} lg={8}>
            {/* Equal squares, three to a row; design photos carry the design's name. Tap to see it whole.
                Two rows show; more photos scroll inside the box, so it never grows. */}
            <Card style={{ height: "100%" }} title={`Photos (${c.photos.length})`}>
              <Image.PreviewGroup>
                <div
                  style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 10, maxWidth: 520, maxHeight: 262, overflowY: "auto", paddingRight: 4 }}
                >
                  {c.photos.map((p, i) => (
                    <figure key={`${i}:${p.url}`} style={{ margin: 0, minWidth: 0 }}>
                      <Image
                        src={p.url}
                        alt={p.caption ?? title}
                        width="100%"
                        style={{ aspectRatio: "1 / 1", objectFit: "cover", borderRadius: 8, background: "#F1F5F9", border: "1px solid #E2E8F0" }}
                      />
                      {c.photos.some((x) => x.caption) && (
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
                            <Ledger>{c.m}</Ledger> <span style={{ color: "#475569" }}>({c.jobber})</span>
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
                            <span style={{ color: "#475569" }}>· {h.cells[p.id].jobber}</span>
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
            { key: "challans", label: `Fabric sent (${challans.length})`, children: <ChallanTable rows={challans} hide={["catalog"]} /> },
          ]}
        />

      <CatalogDrawer catalog={editing} types={types} parts={allParts} onClose={() => setEditing(undefined)} />
    </>
  );
}
