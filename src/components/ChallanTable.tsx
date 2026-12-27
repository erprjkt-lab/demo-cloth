"use client";

import Link from "next/link";
import type { TableColumnsType } from "antd";
import { DataTable, Ledger } from "@/components/ui";
import { fmtDate } from "@/lib/format";
import type { ChallanRow } from "@/lib/rows";

/** Fabric given out, one row per job: Jobber details and Catalogue details use it.
 *  onOpenJob: the job number opens the job in place (a popup) instead of going to Job Work. */
export function ChallanTable({ rows, hide = [], onOpenJob }: { rows: ChallanRow[]; hide?: ("jobber" | "catalog")[]; onOpenJob?: (r: ChallanRow) => void }) {
  const columns: TableColumnsType<ChallanRow> = [
    {
      title: "Job",
      dataIndex: "job",
      render: (j, r) =>
        !r.jobId ? (
          <Ledger>{r.no}</Ledger>
        ) : onOpenJob ? (
          <a role="button" onClick={() => onOpenJob(r)}>
            {j}
          </a>
        ) : (
          <Link href={`/jobs?view=${r.jobId}`}>{j}</Link>
        ),
    },
    { title: "Date", dataIndex: "date", render: (d) => fmtDate(new Date(d)) },
    ...(hide.includes("jobber") ? [] : [{ title: "Jobber", dataIndex: "jobber" }]),
    ...(hide.includes("catalog") ? [] : [{ title: "Catalogue", dataIndex: "catalog", responsive: ["md" as const] }]),
    { title: "Lines", dataIndex: "lines", align: "right", responsive: ["lg"] },
    { title: "Lumps", dataIndex: "lumps", align: "right", responsive: ["md"] },
    { title: "Meters", dataIndex: "meters", align: "right", render: (m) => <Ledger>{m}</Ledger> },
    { title: "Entered by", dataIndex: "createdBy", responsive: ["xl"] },
  ];

  return (
    <DataTable<ChallanRow>
      columns={columns}
      data={rows}
      totalLabel="entries"
      search={(r) => `${r.job ?? r.no} ${r.jobber} ${r.catalog}`}
      searchPlaceholder="Search job, jobber, catalogue"
    />
  );
}
