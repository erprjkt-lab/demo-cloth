"use client";

import { useState } from "react";
import Link from "next/link";
import { DeleteOutlined, EditOutlined, EyeOutlined, PictureOutlined, PlusOutlined, RollbackOutlined, SendOutlined } from "@ant-design/icons";
import { Button, Image, Popover, Tag, Tooltip } from "antd";
import type { TableColumnsType } from "antd";
import { DataTable, FieldLines, Ledger, PageHeader, useNewFromLink, useRun } from "@/components/ui";
import { fmtDate } from "@/lib/format";
import type { MasterOption } from "@/lib/masters";
import { deleteCatalog, setCatalogDispatched } from "./actions";
import { CatalogDrawer, type CatalogInput } from "./CatalogDrawer";

type Row = CatalogInput & { designCount: number; totalPieces: number | null; updatedAt: Date; dispatchedAt: Date | null };

const n = (v: number) => v.toLocaleString("en-IN");
/** "1 design × 100 pcs = 100": designs × pieces per design = total. */
const pieces = (r: Row) =>
  r.piecesPerDesign === null || r.totalPieces === null ? (
    "—"
  ) : (
    <Ledger>
      {n(r.designCount)} design{r.designCount === 1 ? "" : "s"} × {n(r.piecesPerDesign)} pcs = <b>{n(r.totalPieces)}</b>
    </Ledger>
  );

export function CatalogsClient({
  dispatched,
  rows,
  canWrite,
  canModify,
  canDelete,
  types,
  parts,
}: {
  /** The Dispatched page: dispatch date column, "Move back" instead of "Dispatch", no New button. */
  dispatched: boolean;
  rows: Row[];
  types: MasterOption[];
  parts: MasterOption[];
  canWrite: boolean;
  canModify: boolean;
  canDelete: boolean;
}) {
  const run = useRun();
  const [editing, setEditing] = useState<CatalogInput | null | undefined>(undefined);
  const closedNew = useNewFromLink(() => canWrite && setEditing(null));

  const columns: TableColumnsType<Row> = [
    {
      title: "Image",
      key: "image",
      width: 72,
      // Hover shows it bigger; a click (or tap on a phone) opens it full screen, without opening the catalogue.
      // Full screen swipes through all the catalogue's photos.
      render: (_, r) =>
        r.photos[0] ? (
          <Popover
            placement="right"
            mouseEnterDelay={0.2}
            styles={{ container: { padding: 6 } }}
            // eslint-disable-next-line @next/next/no-img-element -- a plain hover preview
            content={<img src={r.photos[0].url} alt={r.name} style={{ display: "block", width: 280, maxHeight: 360, objectFit: "contain", borderRadius: 6 }} />}
          >
            <span onClick={(e) => e.stopPropagation()} style={{ position: "relative", display: "inline-block", cursor: "zoom-in" }}>
              <Image.PreviewGroup items={r.photos.map((p) => p.url)}>
                <Image src={r.photos[0].url} width={44} height={44} style={{ objectFit: "cover", borderRadius: 8 }} alt={r.name} />
              </Image.PreviewGroup>
              {r.photos.length > 1 && (
                <span style={{ position: "absolute", right: -4, bottom: -4, minWidth: 18, padding: "0 4px", borderRadius: 9, background: "#0F172A", color: "#fff", fontSize: 11, lineHeight: "18px", textAlign: "center", pointerEvents: "none" }}>
                  {r.photos.length}
                </span>
              )}
            </span>
          </Popover>
        ) : (
          <Tooltip title="No photo yet. Add one with Edit.">
            <span style={{ width: 44, height: 44, borderRadius: 8, background: "#F1F5F9", border: "1px dashed #CBD5E1", display: "grid", placeItems: "center", alignContent: "center", color: "#94A3B8", fontSize: 16 }}>
              <PictureOutlined />
            </span>
          </Tooltip>
        ),
    },
    {
      title: "Catalogue",
      dataIndex: "name",
      render: (_, r) => (
        <Link href={`/catalogs/${r.id}`} style={{ fontWeight: 600 }}>
          {r.name} {r.volume}
        </Link>
      ),
    },
    { title: "Type", dataIndex: "typeName", render: (t: string) => <Tag>{t}</Tag> },
    // Dispatched shows the designs inside Pieces ("1 design × 100 pcs = 100").
    { title: "Designs", dataIndex: "designCount", align: "right", hidden: dispatched },
    { title: "Pieces", key: "pieces", hidden: !dispatched, render: (_, r) => pieces(r) },
    { title: "Fabric", dataIndex: "fabric", responsive: ["xl"], render: (v) => v ?? "—" },
    dispatched
      ? { title: "Dispatched", dataIndex: "dispatchedAt", responsive: ["lg"], render: (d) => fmtDate(new Date(d)) }
      : { title: "Updated", dataIndex: "updatedAt", responsive: ["lg"], render: (d) => fmtDate(new Date(d)) },
  ];

  return (
    <>
      <PageHeader
        title={dispatched ? "Dispatched" : "Catalogues"}
        subtitle={dispatched ? "Finished catalogues that have been sent out — latest first" : "Designs, size ratios and pieces — newest first"}
        breadcrumbs={[{ label: "Home", href: "/" }, { label: "Catalogues" }]}
        actions={
          canWrite &&
          !dispatched && (
            <Button type="primary" icon={<PlusOutlined />} onClick={() => setEditing(null)}>
              New Catalogue
            </Button>
          )
        }
      />
      <DataTable<Row>
        fill
        columns={columns}
        data={rows}
        totalLabel="catalogues"
        mobileRow={(r) => (
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            {columns[0].render!(null, r, 0) as React.ReactNode}
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 16, fontWeight: 600 }}>
                {r.name} {r.volume}
              </div>
              <div style={{ marginTop: 4 }}>
                <FieldLines
                  items={[
                    ["Type", r.typeName],
                    dispatched ? ["Pieces", pieces(r)] : ["Designs", r.designCount],
                  ]}
                />
              </div>
            </div>
          </div>
        )}
        search={(r) => `${r.name} ${r.volume ?? ""} ${r.code ?? ""} ${r.fabric ?? ""}`}
        searchPlaceholder="Search name, volume, code"
        actions={(r) => [
          { key: "view", label: "View", icon: <EyeOutlined />, href: `/catalogs/${r.id}` },
          {
            key: "dispatch",
            label: "Dispatch",
            icon: <SendOutlined />,
            hidden: !canModify || dispatched,
            confirm: `Dispatch ${[r.name, r.volume].filter(Boolean).join(" ")}? It moves to Dispatched and can't be picked for new jobs.`,
            onClick: () => run(setCatalogDispatched(r.id, true), "Catalogue dispatched"),
          },
          {
            key: "undispatch",
            label: "Move back",
            icon: <RollbackOutlined />,
            hidden: !canModify || !dispatched,
            confirm: `Move ${r.name} back to Catalogues?`,
            onClick: () => run(setCatalogDispatched(r.id, false), "Moved back to Catalogues"),
          },
          { key: "edit", label: "Edit", icon: <EditOutlined />, hidden: !canModify, onClick: () => setEditing(r) },
          {
            key: "delete",
            label: "Delete",
            icon: <DeleteOutlined />,
            danger: true,
            hidden: !canDelete,
            confirm: `Delete ${r.name}?`,
            onClick: () => run(deleteCatalog(r.id), "Catalogue deleted"),
          },
        ]}
      />
      <CatalogDrawer
        catalog={editing}
        types={types}
        parts={parts}
        onClose={() => {
          setEditing(undefined);
          closedNew();
        }}
      />
    </>
  );
}
