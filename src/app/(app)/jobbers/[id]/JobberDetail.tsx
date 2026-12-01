"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { EditOutlined } from "@ant-design/icons";
import { Button, Card, Descriptions, Tabs } from "antd";
import { DataTable, FieldLines, JobStatusDot, Ledger, PageHeader } from "@/components/ui";
import { ChallanTable } from "@/components/ChallanTable";
import { fmtDate } from "@/lib/format";
import { jobNo, type JobStatus } from "@/lib/jobs";
import type { ChallanRow } from "@/lib/rows";
import { JobberDrawer, type Jobber } from "../JobberDrawer";

type Job = {
  id: string;
  no: number;
  /** The job card's date (the Date on the job form). */
  date: Date;
  catalog: string | null;
  pieces: number | null;
  status: JobStatus;
  received: number | null;
  /** Parts given out with their meters. */
  work: { part: string; meters: string }[];
};
const count = (v: number | null, color?: string) =>
  v === null ? "—" : <Ledger><span style={{ color: v > 0 ? color : undefined }}>{v.toLocaleString("en-IN")}</span></Ledger>;
const workLines = (work: Job["work"]) =>
  work.length === 0 ? (
    <span style={{ color: "#94A3B8" }}>—</span>
  ) : (
    <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
      {work.map((w) => (
        <span key={w.part} style={{ whiteSpace: "nowrap" }}>
          <b style={{ fontWeight: 700 }}>{w.part}</b> <span style={{ fontVariantNumeric: "tabular-nums", color: "#334155" }}>{w.meters} m</span>
        </span>
      ))}
    </div>
  );
type CatalogHistory = { id: string; catalog: string; challans: number; meters: string };

export function JobberDetail({
  jobber,
  canModify,
  jobs,
  challans,
  catalogs,
}: {
  jobber: Jobber;
  canModify: boolean;
  jobs: Job[];
  challans: ChallanRow[];
  catalogs: CatalogHistory[];
}) {
  const router = useRouter();
  const [editing, setEditing] = useState<Jobber | undefined>();

  return (
    <>
      <PageHeader
        title={jobber.name}
        subtitle={jobber.ownerName ?? undefined}
        breadcrumbs={[{ label: "Jobbers", href: "/jobbers" }, { label: jobber.name }]}
        actions={
          canModify && (
            <Button icon={<EditOutlined />} onClick={() => setEditing(jobber)}>
              Edit
            </Button>
          )
        }
      />

      <Card style={{ marginBottom: 12 }}>
        <Descriptions
          size="small"
          column={{ xs: 1, sm: 2, lg: 3 }}
          items={[
            { label: "Owner", children: jobber.ownerName ?? "—" },
            { label: "GST no", children: jobber.gstNo ?? "—" },
            {
              label: "Mobile",
              children: [jobber.mobile1, jobber.mobile2].filter(Boolean).map((m, i) => (
                <span key={m}>
                  {i > 0 && ", "}
                  <a href={`tel:${m}`}>{m}</a>
                </span>
              )),
            },
            { label: "Address", children: jobber.address ?? "—" },
          ]}
        />
      </Card>

      <Tabs
          items={[
            {
              key: "jobs",
              label: `Job Work (${jobs.length})`,
              children: (
                <DataTable<Job>
                  data={jobs}
                  totalLabel="jobs"
                  search={(j) => `${jobNo(j.no)} ${j.catalog ?? ""}`}
                  searchPlaceholder="Search job"
                  columns={[
                    { title: "Job No", dataIndex: "no", render: (no, j) => <Link href={`/jobs/${j.id}`}><Ledger>{jobNo(no)}</Ledger></Link> },
                    { title: "Date", dataIndex: "date", render: (d: Date) => fmtDate(new Date(d)) },
                    { title: "Catalogue", dataIndex: "catalog", render: (v) => v ?? "—" },
                    // Each part on its own line: "Top 200.00 m".
                    { title: "Work", key: "work", render: (_, j) => workLines(j.work) },
                    { title: "Pieces sent", dataIndex: "pieces", align: "right", render: (v) => count(v) },
                    { title: "Received", dataIndex: "received", align: "right", render: (v) => count(v) },
                    { title: "Status", dataIndex: "status", render: (s) => <JobStatusDot status={s} /> },
                  ]}
                  // Phone: job number and status, catalogue, then one line per part.
                  mobileRow={(j) => (
                    <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                      <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                        <span style={{ fontSize: 16, fontWeight: 600 }}>
                          <Ledger>{jobNo(j.no)}</Ledger>
                        </span>
                        <JobStatusDot status={j.status} size={7} />
                      </div>
                      <FieldLines
                        items={[
                          ["Date", fmtDate(new Date(j.date))],
                          ["Catalogue", <b key="c" style={{ fontWeight: 700 }}>{j.catalog ?? "—"}</b>],
                          ["Pieces sent", j.pieces ? j.pieces.toLocaleString("en-IN") : "—"],
                          ["Received", j.received !== null ? j.received.toLocaleString("en-IN") : "—"],
                        ]}
                      />
                      <div style={{ fontSize: 14 }}>{workLines(j.work)}</div>
                    </div>
                  )}
                  onOpen={(j) => router.push(`/jobs/${j.id}`)}
                />
              ),
            },
            {
              key: "challans",
              label: `Fabric sent (${challans.length})`,
              children: <ChallanTable rows={challans} hide={["jobber"]} />,
            },
            {
              key: "catalogs",
              label: "Catalogue history",
              children: (
                <DataTable<CatalogHistory>
                  pagination={false}
                  data={catalogs}
                  totalLabel="catalogues"
                  columns={[
                    { title: "Catalogue", dataIndex: "catalog", render: (c, r) => <Link href={`/catalogs/${r.id}`}>{c}</Link> },
                    { title: "Jobs", dataIndex: "challans", align: "right" },
                    { title: "Meters", dataIndex: "meters", align: "right", render: (m) => <Ledger>{m}</Ledger> },
                  ]}
                />
              ),
            },
          ]}
        />

      <JobberDrawer jobber={editing} onClose={() => setEditing(undefined)} />
    </>
  );
}
