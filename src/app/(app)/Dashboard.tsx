"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { RightOutlined } from "@ant-design/icons";
import { Button, Card } from "antd";
import { DataTable, Due, FieldLines, JobStatusDot, Ledger, PageHeader, useScreen } from "@/components/ui";
import { jobNo, type JobStatus } from "@/lib/jobs";

type Running = { id: string; no: number; catalog: string | null; status: JobStatus; dueDate: Date | null; jobber: string };
type Upcoming = { id: string; title: string; dueAt: Date; assignedTo: string };

const panelHead: React.CSSProperties = { margin: 0, fontSize: 16, fontWeight: 600 };
const rowLine: React.CSSProperties = { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, padding: "12px 0", borderTop: "1px solid #F1F5F9", fontSize: 14, color: "#0F172A" };

export function Dashboard({
  greeting,
  today,
  counts,
  running,
  upcoming,
}: {
  greeting: string;
  today: string;
  counts: { running: number; drafts: number; toReceive: number; openIssues: number; dueReminders: number };
  running: Running[];
  upcoming: Upcoming[];
}) {
  const router = useRouter();
  const { phone, desktop } = useScreen();
  const todo = [
    { n: counts.drafts, text: counts.drafts === 1 ? "draft to approve" : "drafts to approve", href: "/jobs?tab=drafts" },
    { n: counts.toReceive, text: counts.toReceive === 1 ? "job to receive and check" : "jobs to receive and check", href: "/jobs?tab=receive" },
    { n: counts.openIssues, text: counts.openIssues === 1 ? "QC issue still open" : "QC issues still open", href: "/jobs?tab=issues" },
    { n: counts.dueReminders, text: counts.dueReminders === 1 ? "reminder due" : "reminders due", href: "/tasks" },
  ].filter((t) => t.n > 0);

  return (
    <>
      <PageHeader
        title={greeting}
        subtitle={today}
        actions={
          <Link href="/jobs/new">
            <Button type="primary">New job</Button>
          </Link>
        }
      />

      <div style={{ display: "grid", gridTemplateColumns: desktop ? "minmax(0, 2fr) minmax(0, 1fr)" : "minmax(0, 1fr)", gap: phone ? 16 : 24, alignItems: "start" }}>
        <DataTable<Running>
          cardTitle={
            // Total from the database: the table itself loads at most 50 rows.
            <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
              Running job work
              <span style={{ padding: "1px 9px", borderRadius: 999, background: "#0369A1", color: "#FFFFFF", fontSize: 13, fontWeight: 700, lineHeight: "20px" }}>
                {counts.running}
              </span>
            </span>
          }
          cardExtra={<Link href="/jobs">View all</Link>}
          data={running}
          totalLabel="running jobs"
          pagination={{ pageSize: 8, hideOnSinglePage: true }}
          locale={{ emptyText: "No jobs with jobbers right now" }}
          onOpen={(j) => router.push(`/jobs?view=${j.id}`)}
          columns={[
            {
              title: "Job",
              key: "job",
              render: (_, j) => (
                <div>
                  <div style={{ fontWeight: 600 }}>
                    <Ledger>{jobNo(j.no)}</Ledger>
                  </div>
                  <div style={{ fontSize: 13, color: "#475569", marginTop: 2 }}>{j.catalog ?? "—"}</div>
                </div>
              ),
            },
            { title: "Jobber", dataIndex: "jobber" },
            { title: "Status", dataIndex: "status", render: (s: JobStatus) => <JobStatusDot status={s} /> },
            { title: "Due", key: "due", align: "right", render: (_, j) => <Due at={j.dueDate} /> },
          ]}
          mobileRow={(j) => (
            <div style={{ display: "flex", justifyContent: "space-between", gap: 12 }}>
              <div style={{ display: "flex", flexDirection: "column", gap: 3, minWidth: 0 }}>
                <span style={{ fontSize: 15, fontWeight: 600 }}>
                  <Ledger>{jobNo(j.no)}</Ledger>
                </span>
                <FieldLines
                  items={[
                    ["Catalogue", j.catalog ?? "—"],
                    ["Jobber", j.jobber],
                  ]}
                />
                <span style={{ fontSize: 14 }}>
                  <JobStatusDot status={j.status} size={7} />
                </span>
              </div>
              <span style={{ flexShrink: 0, fontSize: 14 }}>
                <Due at={j.dueDate} />
              </span>
            </div>
          )}
        />

        <div style={{ display: "flex", flexDirection: "column", gap: phone ? 16 : 24 }}>
          <Card styles={{ body: { padding: "18px 24px 8px" } }}>
            <h2 style={panelHead}>Needs your attention</h2>
            <div style={{ marginTop: 6 }}>
              {todo.length === 0 ? (
                <p style={{ ...rowLine, color: "#475569", margin: 0 }}>All clear. Nothing waiting on you.</p>
              ) : (
                todo.map((t) => (
                  <Link key={t.href + t.text} href={t.href} style={rowLine}>
                    <span>
                      <b style={{ fontWeight: 600 }}>{t.n}</b> {t.text}
                    </span>
                    <RightOutlined style={{ fontSize: 11, color: "#94A3B8" }} />
                  </Link>
                ))
              )}
            </div>
          </Card>

          <Card styles={{ body: { padding: "18px 24px 8px" } }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <h2 style={panelHead}>Upcoming tasks</h2>
              <Link href="/tasks" style={{ fontSize: 14, fontWeight: 500 }}>
                All tasks
              </Link>
            </div>
            <div style={{ marginTop: 6 }}>
              {upcoming.length === 0 ? (
                <p style={{ ...rowLine, color: "#475569", margin: 0 }}>Nothing due in the next 7 days.</p>
              ) : (
                upcoming.map((t) => (
                  <Link key={t.id} href="/tasks" style={rowLine}>
                    <span style={{ minWidth: 0 }}>
                      {t.title}
                      <span style={{ display: "block", fontSize: 13, color: "#475569" }}>{t.assignedTo}</span>
                    </span>
                    <span style={{ flexShrink: 0, fontSize: 14 }}>
                      <Due at={t.dueAt} />
                    </span>
                  </Link>
                ))
              )}
            </div>
          </Card>
        </div>
      </div>
    </>
  );
}
