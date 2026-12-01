"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import dayjs from "dayjs";
import { CloseOutlined, DeleteOutlined, DownloadOutlined, EditOutlined, HistoryOutlined, SwapOutlined } from "@ant-design/icons";
import { Alert, App, Button, Card, DatePicker, Drawer, Form, Image, Input, InputNumber, Modal, Popconfirm, Select, Space, Timeline } from "antd";
import type { TableColumnsType } from "antd";
import { DataTable, Due, FieldLines, JobStatusDot, Ledger, PageHeader, StatusDot, TabFilter, useDrawerSize, useRun, useScreen } from "@/components/ui";
import { challanUrl } from "@/lib/download";
import { fmtDate, fmtDateTime } from "@/lib/format";
import { FONT_DISPLAY } from "@/lib/theme";
import {
  canSetStatus,
  JOB_STATUS,
  JOB_STEPS,
  jobNo,
  NEXT_STEP,
  nextStatus,
  QC_ISSUE_LABEL,
  QC_RESULT,
  TRANSFERABLE,
  type JobStatus,
  type QcResult,
} from "@/lib/jobs";
import type { Action } from "@/lib/permissions";
import { sumMeters } from "@/lib/validation";
import { approveJob, deleteJob, getJobDetail, saveJob, setFabricPhoto, setJobStatus } from "./actions";
import { PhotoInput, type Photo } from "@/components/PhotoInput";
import { QcModal } from "./QcModal";

type Role = "ADMIN" | "STAFF" | "JOBBER";
type Option = { id: string; name: string };
export type JobRow = {
  id: string;
  no: number;
  title: string;
  jobberId: string;
  jobber: string;
  catalogId: string | null;
  catalog: string | null;
  pieces: number | null;
  /** Pieces due back at the next QC: all of them, or after a rework only what went back. */
  due: number | null;
  dueDate: string | null;
  notes: string | null;
  status: JobStatus;
  challans: number;
  lastQc: QcResult | null;
  received: number | null;
  rejected: number | null;
  notReceived: number | null;
  openIssues: number;
  /** Rework asked for in the last QC, in one line; null when there's nothing to fix. */
  fix: string | null;
  updatedAt: Date;
};
type Detail = NonNullable<Awaited<ReturnType<typeof getJobDetail>>>;

const n = (v: number) => v.toLocaleString("en-IN");
const WITH_JOBBER: JobStatus[] = ["ASSIGNED", "MATERIAL_RECEIVED", "IN_PROGRESS", "FINISHED"];

/** The next step's button text; a job sent back for rework restarts with "Start rework". */
const stepLabel = (r: { status: JobStatus; fix: string | null }) =>
  r.fix && r.status === "MATERIAL_RECEIVED" ? "Start rework" : (NEXT_STEP[r.status]?.label ?? "");

type Tab = "all" | "drafts" | "with" | "receive" | "completed" | "issues" | "todo" | "done";
const IN_TAB: Record<Tab, (r: JobRow) => boolean> = {
  all: () => true,
  drafts: (r) => r.status === "DRAFT",
  with: (r) => WITH_JOBBER.includes(r.status),
  receive: (r) => r.status === "SENT_BACK",
  completed: (r) => r.status === "COMPLETED",
  issues: (r) => r.openIssues > 0,
  todo: (r) => r.status !== "COMPLETED",
  done: (r) => r.status === "COMPLETED",
};

/** "990 received · 5 rejected · 10 not received", or "· all accepted"; null before the first QC. */
function qcLine(r: Pick<JobRow, "received" | "rejected" | "notReceived">) {
  if (r.received === null) return null;
  const short = [r.rejected ? `${n(r.rejected)} rejected` : "", r.notReceived ? `${n(r.notReceived)} not received` : ""].filter(Boolean);
  return `${n(r.received)} received · ${short.length ? short.join(" · ") : "all accepted"}`;
}

/** Who has the job now, shown after the status ("Sent back · waiting for you"). */
function whoseTurn(r: JobRow, office: boolean) {
  if (r.status === "COMPLETED") return r.lastQc ? QC_RESULT[r.lastQc].label : null;
  if (r.status === "DRAFT") return "waiting for approval";
  const by = NEXT_STEP[r.status]?.by;
  if (office) return by === "JOBBER" ? `with ${r.jobber}` : "waiting for you";
  return by === "JOBBER" ? "your turn" : "with the office";
}

const muted: React.CSSProperties = { fontSize: 14, color: "#475569" };
const Num = ({ v, tone }: { v: number | null; tone?: string }) =>
  v === null ? <span style={{ color: "#94A3B8" }}>—</span> : <Ledger><span style={{ color: v > 0 ? tone : undefined, fontWeight: v > 0 && tone ? 600 : undefined }}>{n(v)}</span></Ledger>;

export function JobsClient({
  rows,
  role,
  perms,
  canTransfer,
  initialViewId,
  initialTab,
  jobbers,
  catalogs,
  detailId,
}: {
  rows: JobRow[];
  role: Role;
  perms: Action[];
  canTransfer: boolean;
  initialViewId?: string;
  /** From the dashboard links (?tab=drafts). */
  initialTab?: string;
  jobbers: Option[];
  catalogs: Option[];
  /** Render one job as its own page (/jobs/[id]) instead of the list. */
  detailId?: string;
}) {
  const run = useRun();
  const router = useRouter();
  const { desktop } = useScreen();
  const office = role !== "JOBBER";
  const canApprove = office && perms.includes("approve");
  // Everything is listed by default, completed jobs included; the tabs narrow it down.
  const [tab, setTab] = useState<Tab>(initialTab && initialTab in IN_TAB ? (initialTab as Tab) : office ? "all" : "todo");
  const [qcJob, setQcJob] = useState<JobRow | null>(null);
  const [editing, setEditing] = useState<JobRow>(); // new jobs have their own page (/jobs/new)
  const [viewingId, setViewingId] = useState<string | null>(null);
  // Always the latest row, so a refresh after an action updates the open drawer too.
  const viewing = rows.find((r) => r.id === viewingId) ?? null;
  // Opened after hydration (a drawer rendered open on the server wouldn't match the client).
  useEffect(() => {
    if (initialViewId) setViewingId(initialViewId);
  }, [initialViewId]);
  const [form] = Form.useForm();
  const [saving, setSaving] = useState<"draft" | "approve" | null>(null);

  const tabs: { key: Tab; label: string }[] = office
    ? [
        { key: "all", label: "All" },
        { key: "drafts", label: "Drafts" },
        { key: "with", label: "With jobbers" },
        { key: "receive", label: "To receive" },
        { key: "completed", label: "Completed" },
        ...(rows.some(IN_TAB.issues) ? [{ key: "issues" as const, label: "QC issues" }] : []),
      ]
    : [
        { key: "todo", label: "To do" },
        { key: "done", label: "Done" },
      ];
  const filtered = rows.filter(IN_TAB[tab]);

  /**
   * The button in a row, if this user has a step to take there: the jobber's own next step, or for
   * the office "Receive & QC" on a job that's been sent back (opens the QC dialog, no confirm).
   */
  const rowStep = (r: JobRow) => {
    if (!perms.includes("modify")) return null;
    if (office) return r.status === "SENT_BACK" ? { label: NEXT_STEP.SENT_BACK!.label, go: () => setQcJob(r), confirm: false } : null;
    const to = nextStatus(r.status);
    if (!to || !canSetStatus(role, r.status, to)) return null;
    return { label: stepLabel(r), go: () => run(setJobStatus(r.id, to), `${jobNo(r.no)}: ${JOB_STATUS[to].label}`), confirm: true };
  };
  const stepButton = (r: JobRow, block?: boolean) => {
    const step = rowStep(r);
    if (!step) return null;
    const btn = (
      <Button type="primary" block={block} onClick={step.confirm ? undefined : step.go} style={block ? { height: 48, fontSize: 15 } : undefined}>
        {step.label}
      </Button>
    );
    return (
      <span onClick={(e) => e.stopPropagation()} style={block ? { display: "block" } : undefined}>
        {step.confirm ? (
          <Popconfirm title={`${step.label} for ${jobNo(r.no)}?`} okText="Yes" onConfirm={step.go}>
            {btn}
          </Popconfirm>
        ) : (
          btn
        )}
      </span>
    );
  };

  function openForm(row: JobRow) {
    form.resetFields();
    form.setFieldsValue({ ...row, dueDate: row.dueDate ? dayjs(row.dueDate) : null });
    setEditing(row);
  }

  /** Saves the edit; on a draft, "approve" also assigns it to the jobber right away. */
  async function submit(mode: "draft" | "approve") {
    if (!editing) return;
    const v = await form.validateFields();
    setSaving(mode);
    const res = await saveJob(editing.id, { ...v, dueDate: v.dueDate ? v.dueDate.format("YYYY-MM-DD") : null });
    const ok =
      res.error || mode === "draft"
        ? await run(Promise.resolve(res), "Job updated")
        : await run(approveJob(res.id!), "Job approved and assigned to the jobber");
    setSaving(null);
    if (ok) setEditing(undefined);
  }

  const jobCell = (r: JobRow) => (
    <div style={{ minWidth: 160, maxWidth: 320 }}>
      <div style={{ fontWeight: 600 }}>
        <Ledger>{jobNo(r.no)}</Ledger>
      </div>
      <div style={{ fontSize: 13, color: "#475569", marginTop: 2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={r.catalog ?? undefined}>
        {r.catalog ?? "—"}
        {!office && r.pieces ? ` · ${n(r.pieces)} pcs` : ""}
      </div>
    </div>
  );
  const statusCell = (r: JobRow, withQc: boolean) => (
    <div>
      <JobStatusDot status={r.status} />
      {withQc && qcLine(r) && <div style={{ fontSize: 13, color: "#475569", marginTop: 3 }}>{qcLine(r)}</div>}
      {r.openIssues > 0 && (
        <div style={{ fontSize: 13, color: "#B91C1C", marginTop: 3 }}>
          {r.openIssues} open QC issue{r.openIssues === 1 ? "" : "s"}
        </div>
      )}
    </div>
  );
  const dueCell = (r: JobRow) => <Due at={r.dueDate} done={r.status === "COMPLETED"} />;

  const columns: TableColumnsType<JobRow> = office
    ? [
        { title: "Job", key: "job", render: (_, r) => jobCell(r) },
        { title: "Jobber", dataIndex: "jobber" },
        // On tablets the QC counts move under the status (their own columns are desktop only).
        { title: "Status", key: "status", render: (_, r) => statusCell(r, !desktop) },
        { title: "Received", dataIndex: "received", align: "right", responsive: ["xl"], render: (v) => <Num v={v} /> },
        { title: "Rejected", dataIndex: "rejected", align: "right", responsive: ["xl"], render: (v) => <Num v={v} tone="#B91C1C" /> },
        { title: "Not received", dataIndex: "notReceived", align: "right", responsive: ["xl"], render: (v) => <Num v={v} tone="#B45309" /> },
        { title: "Due", key: "due", align: "right", render: (_, r) => dueCell(r) },
        // Only when a row in view has something to do (e.g. Receive & QC), so other tabs keep the space.
        { title: "", key: "step", align: "right", hidden: !filtered.some((r) => rowStep(r)), render: (_, r) => stepButton(r) },
      ]
    : [
        { title: "Job", key: "job", render: (_, r) => jobCell(r) },
        { title: "Status", key: "status", render: (_, r) => statusCell(r, true) },
        { title: "Due", key: "due", render: (_, r) => dueCell(r) },
        { title: "", key: "step", align: "right", render: (_, r) => stepButton(r) },
      ];

  const mobileRow = (r: JobRow) => (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 12 }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 3, minWidth: 0 }}>
          <span style={{ fontSize: office ? 15 : 16, fontWeight: 600 }}>
            <Ledger>{jobNo(r.no)}</Ledger>
          </span>
          <FieldLines items={[["Catalogue", r.catalog ?? "—"], office ? ["Jobber", r.jobber] : ["Pieces", r.pieces ? `${n(r.pieces)} pcs` : "—"]]} />
          <span style={{ fontSize: 14 }}>
            <JobStatusDot status={r.status} size={7} />
          </span>
          {qcLine(r) && <span style={{ fontSize: 13, color: "#475569" }}>{qcLine(r)}</span>}
          {office && r.openIssues > 0 && (
            <span style={{ fontSize: 13, color: "#B91C1C" }}>
              {r.openIssues} open QC issue{r.openIssues === 1 ? "" : "s"}
            </span>
          )}
        </div>
        <span style={{ flexShrink: 0, fontSize: 14 }}>{dueCell(r)}</span>
      </div>
      {!office && r.fix && <span style={{ fontSize: 14, color: "#B91C1C" }}>Sent back to fix: {r.fix}</span>}
      {stepButton(r, true)}
    </div>
  );

  return (
    <>
      {detailId ? (
        <PageHeader title="Job details" breadcrumbs={[{ label: office ? "Job Work" : "My Jobs", href: "/jobs" }, { label: "Job details" }]} />
      ) : (
        <>
      <PageHeader
        title={office ? "Job Work" : "My Jobs"}
        subtitle={office ? "Work given to jobbers and where each job stands" : "Tap the button when each step is done"}
        actions={
          office &&
          perms.includes("write") && (
            <Link href="/jobs/new">
              <Button type="primary">New job</Button>
            </Link>
          )
        }
      />

      <DataTable<JobRow>
        fill
        columns={columns}
        data={filtered}
        totalLabel="jobs"
        search={(r) => `${jobNo(r.no)} ${r.title} ${r.jobber} ${r.catalog ?? ""}`}
        searchPlaceholder="Search jobs"
        toolbar={<TabFilter value={tab} onChange={setTab} items={tabs.map((t) => ({ ...t, count: rows.filter(IN_TAB[t.key]).length }))} />}
        onOpen={(r) => setViewingId(r.id)}
        mobileRow={mobileRow}
      />
        </>
      )}

      <Drawer
        title={editing ? `Edit ${jobNo(editing.no)}` : "Edit job"}
        open={!!editing}
        onClose={() => setEditing(undefined)}
        size={useDrawerSize(520)}
        footer={
          <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", flexWrap: "wrap" }}>
            <Button onClick={() => setEditing(undefined)}>Cancel</Button>
            {editing && editing.status !== "DRAFT" ? (
              <Button type="primary" loading={saving === "draft"} onClick={() => submit("draft")}>
                Save
              </Button>
            ) : (
              <>
                <Button type={canApprove ? "default" : "primary"} loading={saving === "draft"} disabled={!!saving} onClick={() => submit("draft")}>
                  Save as draft
                </Button>
                {canApprove && (
                  <Button type="primary" loading={saving === "approve"} disabled={!!saving} onClick={() => submit("approve")}>
                    Save & approve
                  </Button>
                )}
              </>
            )}
          </div>
        }
      >
        {editing?.status === "DRAFT" && (
          <p style={{ ...muted, fontSize: 14, marginTop: 0, marginBottom: 20 }}>
            {canApprove
              ? "A draft stays with the office. Approve it to assign it: the jobber is notified and can start."
              : "This is saved as a draft. An admin approves it before it reaches the jobber."}
          </p>
        )}
        <Form form={form} layout="vertical" requiredMark="optional">
          <Form.Item
            name="jobberId"
            label="Jobber"
            rules={[{ required: true, message: "Pick a jobber" }]}
            extra={editing && editing.status !== "DRAFT" ? "Already assigned. Use Transfer to move it to another jobber." : undefined}
          >
            <Select
              showSearch
              optionFilterProp="label"
              placeholder="Select jobber"
              disabled={!!editing && editing.status !== "DRAFT"}
              options={jobbers.map((j) => ({ value: j.id, label: j.name }))}
            />
          </Form.Item>
          <Form.Item name="catalogId" label="Catalogue" extra={editing?.challans ? "The fabric lines are from this catalogue." : undefined}>
            <Select
              allowClear
              showSearch
              optionFilterProp="label"
              placeholder="Select catalogue"
              disabled={!!editing?.challans}
              options={catalogs.map((c) => ({ value: c.id, label: c.name }))}
            />
          </Form.Item>
          <Form.Item name="pieces" label="Pieces">
            <InputNumber min={1} style={{ width: "100%" }} placeholder="e.g. 1000" inputMode="numeric" />
          </Form.Item>
          <Form.Item name="dueDate" label="Due date">
            <DatePicker style={{ width: "100%" }} format="DD MMM YYYY" inputReadOnly />
          </Form.Item>
          <Form.Item name="notes" label="Remarks">
            <Input.TextArea rows={3} />
          </Form.Item>
        </Form>
      </Drawer>

      <JobViewDrawer
        job={detailId ? (rows.find((r) => r.id === detailId) ?? null) : viewing}
        asPage={!!detailId}
        role={role}
        canModify={perms.includes("modify")}
        canApprove={canApprove}
        canDelete={perms.includes("delete")}
        canTransfer={canTransfer}
        onReceive={() => viewing && setQcJob(viewing)}
        onEdit={() => viewing && openForm(viewing)}
        onClose={() => {
          if (detailId) return router.push("/jobs"); // e.g. after deleting it
          setViewingId(null);
          // Drop ?view= so a reload or a copied link doesn't reopen the drawer. replaceState (not
          // router.replace) only edits the address bar: no refetch, no new history entry.
          const url = new URL(window.location.href);
          if (url.searchParams.has("view")) {
            url.searchParams.delete("view");
            window.history.replaceState(null, "", url);
          }
        }}
      />

      <QcModal job={qcJob} onClose={() => setQcJob(null)} />
    </>
  );
}

function JobViewDrawer({
  job,
  asPage,
  role,
  canModify,
  canApprove,
  canDelete,
  canTransfer,
  onReceive,
  onEdit,
  onClose,
}: {
  job: JobRow | null;
  /** On its own page: a card instead of a drawer, no close button. */
  asPage?: boolean;
  role: Role;
  canModify: boolean;
  canApprove: boolean;
  canDelete: boolean;
  canTransfer: boolean;
  onReceive: () => void;
  onEdit: () => void;
  onClose: () => void;
}) {
  const run = useRun();
  const router = useRouter();
  const { modal } = App.useApp();
  const { phone } = useScreen();
  const office = role !== "JOBBER";
  const [detail, setDetail] = useState<Detail | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [changing, setChanging] = useState(false);
  const [newStatus, setNewStatus] = useState<JobStatus>();
  const [note, setNote] = useState("");

  async function changePhoto(challanId: string, photo: Photo) {
    if (await run(setFabricPhoto(challanId, photo), photo ? "Photo saved" : "Photo removed"))
      setDetail((d) => d && { ...d, fabric: d.fabric.map((f) => (f.id === challanId ? { ...f, photo } : f)) });
  }

  // Reload whenever a different job (or a new status of the same job) is shown.
  const jobId = job?.id;
  const jobStatus = job?.status;
  useEffect(() => {
    if (!jobId) return;
    let live = true;
    setHistoryOpen(false);
    getJobDetail(jobId).then((d) => live && setDetail(d));
    return () => {
      live = false;
    };
  }, [jobId, jobStatus]);
  const d = detail && detail.id === jobId ? detail : null;

  const next = job && nextStatus(job.status);
  // The one main button: approve a draft, receive with QC, or this user's own next step.
  const main =
    !job || !next
      ? null
      : job.status === "DRAFT"
        ? canApprove && { label: NEXT_STEP.DRAFT!.label, go: () => run(approveJob(job.id), `${jobNo(job.no)} approved and assigned`) }
        : job.status === "SENT_BACK"
          ? office && canModify && { label: NEXT_STEP.SENT_BACK!.label, go: onReceive }
          : canModify && canSetStatus(role, job.status, next) && (!office || NEXT_STEP[job.status]?.by !== "JOBBER")
            ? { label: stepLabel(job), go: () => run(setJobStatus(job.id, next, note), `${jobNo(job.no)}: ${JOB_STATUS[next].label}`).then((ok) => ok && setNote("")) }
            : null;
  const confirmMain = job?.status !== "SENT_BACK";

  const more = job
    ? [
        office && canModify && { key: "edit", label: "Edit", icon: <EditOutlined />, onClick: onEdit },
        office &&
          job.status !== "DRAFT" && {
            key: "challan",
            label: "Download challan (with our header)",
            icon: <DownloadOutlined />,
            href: challanUrl(job.id),
            target: "_blank",
          },
        office &&
          job.status !== "DRAFT" && {
            key: "challan-printed",
            label: "Download challan (printed paper)",
            icon: <DownloadOutlined />,
            href: challanUrl(job.id, "printed"),
            target: "_blank",
          },
        canTransfer && TRANSFERABLE.includes(job.status) && { key: "transfer", label: "Transfer to another jobber", icon: <SwapOutlined />, href: `/transfers?job=${job.id}` },
        // Corrections only after approval; a draft leaves Draft only by being approved.
        office && canModify && job.status !== "DRAFT" && { key: "status", label: "Change status", icon: <HistoryOutlined />, onClick: () => setChanging(true) },
        // Office can take a step for the jobber (e.g. they called it in).
        office &&
          canModify &&
          next &&
          NEXT_STEP[job.status]?.by === "JOBBER" && {
            key: "step",
            label: `${stepLabel(job)} (for ${job.jobber})`,
            onClick: () => run(setJobStatus(job.id, next), `${jobNo(job.no)}: ${JOB_STATUS[next].label}`),
          },
        canDelete && { key: "delete", label: "Delete", icon: <DeleteOutlined />, danger: true, onClick: () => confirmDelete() },
      ].filter((x): x is Exclude<typeof x, false | undefined | null | ""> => !!x)
    : [];
  function confirmDelete() {
    modal.confirm({
      title: `Delete ${jobNo(job!.no)}?`,
      okText: "Delete",
      okButtonProps: { danger: true },
      onOk: () => run(deleteJob(job!.id), "Job deleted").then((ok) => ok && onClose()),
    });
  }

  const idx = job ? JOB_STEPS.indexOf(job.status) : 0;
  const last = d?.logs.at(-1);
  const turn = job ? whoseTurn(job, office) : null;
  const pad = phone ? 20 : 28;

  const facts: [string, React.ReactNode][] = job
    ? [
        ...(office ? [["Jobber", job.jobber] as [string, React.ReactNode]] : []),
        ["Catalogue", job.catalog ?? "—"],
        ["Pieces sent", job.pieces ? <Ledger>{n(job.pieces)}</Ledger> : "—"],
        ["Due", <Due key="due" at={job.dueDate} done={job.status === "COMPLETED"} />],
        ...(job.notes ? [["Remarks", job.notes] as [string, React.ReactNode]] : []),
        ["Created", d ? `${d.createdBy} · ${fmtDate(new Date(d.createdAt))}` : "…"],
      ]
    : [];

  const drawerSize = useDrawerSize(520);
  const footer =
        job &&
        main && (
          <div style={{ display: "flex", gap: 10 }}>
            {main &&
              (confirmMain ? (
                <Popconfirm title={`${main.label} for ${jobNo(job.no)}?`} okText="Yes" onConfirm={main.go}>
                  <Button type="primary" block style={{ height: 48, fontSize: 15 }}>
                    {main.label}
                  </Button>
                </Popconfirm>
              ) : (
                <Button type="primary" block style={{ height: 48, fontSize: 15 }} onClick={main.go}>
                  {main.label}
                </Button>
              ))}
          </div>
        );
  const content = (
    <>
      {job && (
        <>
          <div style={{ padding: `${phone ? 20 : 24}px 12px 18px ${pad}px`, display: "flex", alignItems: "flex-start", gap: 12, borderBottom: "1px solid #EEF2F6" }}>
            <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 6 }}>
              <h2 style={{ margin: 0, fontFamily: FONT_DISPLAY, fontSize: 24, fontWeight: 700, lineHeight: 1.2 }}>
                <Ledger>{jobNo(job.no)}</Ledger>
              </h2>
              <span style={muted}>{job.catalog ?? "—"}</span>
              <span style={{ fontSize: 14 }}>
                <JobStatusDot status={job.status} label={turn ? `${JOB_STATUS[job.status].label} · ${turn}` : undefined} />
              </span>
            </div>
            {!asPage && (
              <Button type="text" aria-label="Close" style={{ width: 44, height: 44 }} icon={<CloseOutlined style={{ color: "#475569" }} />} onClick={onClose} />
            )}
          </div>

          {/* Every action in view at the top, not tucked in a menu. */}
          {more.length > 0 && (
            <div style={{ padding: `8px ${pad}px`, display: "flex", flexWrap: "wrap", gap: 6, borderBottom: "1px solid #EEF2F6" }}>
              {more.map((m) => (
                <Button
                  key={m.key}
                  size="small"
                  style={{ fontSize: 13 }}
                  icon={m.icon}
                  danger={"danger" in m && m.danger}
                  // The challan PDF: a real link to a new tab, so the app stays open (on iPhone too).
                  href={"target" in m ? m.href : undefined}
                  target={"target" in m ? m.target : undefined}
                  onClick={"target" in m ? undefined : () => ("href" in m && m.href ? router.push(m.href) : "onClick" in m && m.onClick?.())}
                >
                  {m.label}
                </Button>
              ))}
            </div>
          )}

          <div style={{ padding: pad, display: "flex", flexDirection: "column", gap: 24 }}>
            {/* Sent back for rework: what to fix comes first. */}
            {job.fix && (
              <Alert type="error" title={role === "JOBBER" ? "Sent back to fix" : "Sent back for rework"} description={job.fix} />
            )}

            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <div style={{ display: "flex", gap: 4 }} aria-hidden="true">
                {JOB_STEPS.map((s, i) => (
                  <span
                    key={s}
                    style={{
                      flex: 1,
                      height: 6,
                      borderRadius: 3,
                      background: i < idx ? "#0369A1" : i === idx ? JOB_STATUS[job.status].color : "#E2E8F0",
                    }}
                  />
                ))}
              </div>
              <span style={muted}>
                Step {idx + 1} of {JOB_STEPS.length}
                {last && ` · ${last.by}, ${fmtDateTime(last.at)}`}
              </span>
            </div>

            <dl style={{ margin: 0, display: "grid", gridTemplateColumns: phone ? "112px 1fr" : "140px 1fr", rowGap: 14, fontSize: phone ? 16 : 15 }}>
              {facts.map(([k, v]) => (
                <div key={k} style={{ display: "contents" }}>
                  <dt style={{ color: "#475569", fontWeight: 500 }}>{k}</dt>
                  <dd style={{ margin: 0, color: "#0F172A", fontWeight: 600, minWidth: 0, overflowWrap: "anywhere" }}>{v}</dd>
                </div>
              ))}
            </dl>

            <section>
              <h3 style={{ margin: "0 0 8px", fontSize: 17, fontWeight: 700, display: "flex", justifyContent: "space-between" }}>
                Fabric sent
                {d && d.fabric.length > 0 && (
                  <Ledger>
                    <span style={{ fontWeight: 500 }}>{sumMeters(d.fabric.flatMap((f) => f.lines.flatMap((l) => l.lumps)))} m</span>
                  </Ledger>
                )}
              </h3>
              {!d ? (
                <span style={muted}>Loading…</span>
              ) : d.fabric.length === 0 ? (
                <span style={muted}>No fabric recorded on this job.</span>
              ) : (
                d.fabric.map((f) => (
                  <div key={f.id} style={{ display: "flex", flexDirection: "column" }}>
                    <span style={{ ...muted, paddingBottom: 8 }}>
                      {fmtDate(new Date(f.date))}
                      {f.fabricDetail ? ` · ${f.fabricDetail}` : ""}
                    </span>
                    {f.lines.map((l) => (
                      <div key={l.id} style={{ padding: "10px 0", borderTop: "1px solid #F1F5F9", display: "flex", flexDirection: "column", gap: 6 }}>
                        <div style={{ display: "flex", justifyContent: "space-between", gap: 8, fontSize: phone ? 15 : 14 }}>
                          <span>
                            {l.design} · {l.part}
                          </span>
                          <Ledger>
                            <span style={{ color: "#334155" }}>
                              {l.lumps.length} lumps · {l.total} m
                            </span>
                          </Ledger>
                        </div>
                        <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                          {l.lumps.map((m, i) => (
                            <span key={i} style={{ fontSize: 13, padding: "2px 6px", borderRadius: 4, background: "#F1F5F9" }}>
                              <span style={{ color: "#94A3B8", fontSize: 10 }}>{i + 1}</span> <Ledger>{m}</Ledger>
                            </span>
                          ))}
                        </div>
                      </div>
                    ))}
                    {f.remarks && <span style={{ fontSize: 14, color: "#475569", paddingTop: 8 }}>{f.remarks}</span>}
                    {/* Office users can add, change or remove the photo here; jobbers just see it. */}
                    {office && canModify ? (
                      <div style={{ paddingTop: 10 }}>
                        <div style={{ ...muted, paddingBottom: 6 }}>Design photo</div>
                        <PhotoInput value={f.photo} onChange={(p) => changePhoto(f.id, p)} />
                      </div>
                    ) : (
                      f.photo && (
                        <div style={{ paddingTop: 8 }}>
                          <Image src={f.photo.url} width={160} alt="Design" />
                        </div>
                      )
                    )}
                  </div>
                ))
              )}
            </section>

            {(d?.qcs.length ?? 0) > 0 && (
              <section>
                <h3 style={{ margin: "0 0 8px", fontSize: 17, fontWeight: 700 }}>Quality check</h3>
                {d!.qcs.map((q, qi) => (
                  <div key={q.id} style={{ padding: "12px 0", borderTop: "1px solid #F1F5F9", display: "flex", flexDirection: "column", gap: 6 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
                      <StatusDot color={QC_RESULT[q.result].color} label={QC_RESULT[q.result].label} />
                      <span style={{ fontSize: 13, color: "#475569" }}>
                        {q.by} · {fmtDateTime(q.at)}
                      </span>
                    </div>
                    {qi === 0 || q.receivedPieces !== null ? (
                      <span style={{ fontSize: 14, color: "#334155" }}>
                        {qcLine({ received: q.receivedPieces, rejected: q.rejectedPieces, notReceived: q.missingPieces })}
                      </span>
                    ) : null}
                    {q.notes && <span style={{ fontSize: 14, color: "#475569" }}>{q.notes}</span>}
                    {/* A log only: counts are in the line above; other problems (e.g. a reject reason) as plain text.
                        Issues close by themselves at the next Receive & QC, never by hand. */}
                    {q.issues
                      .filter((i) => i.type === "NOT_DONE" || (i.type === "DEFECTIVE" && i.note && i.note !== "Rejected in QC"))
                      .map((i) => (
                        <span key={i.id} style={{ fontSize: 14, color: "#475569" }}>
                          {QC_ISSUE_LABEL[i.type]}
                          {i.qty ? ` · ${i.qty}` : ""}
                          {i.note ? ` · ${i.note}` : ""}
                        </span>
                      ))}
                  </div>
                ))}
              </section>
            )}

            {main && !office && (
              <Input placeholder="Note for the office (optional)" value={note} onChange={(e) => setNote(e.target.value)} />
            )}

            {d && d.logs.length > 0 && (
              <section>
                <Button type="link" style={{ paddingInline: 0, fontWeight: 500 }} onClick={() => setHistoryOpen((o) => !o)}>
                  {historyOpen ? "Hide history" : `Show history (${d.logs.length})`}
                </Button>
                {historyOpen && (
                  <Timeline
                    style={{ marginTop: 12 }}
                    items={[...d.logs].reverse().map((l) => ({
                      color: JOB_STATUS[l.status].color,
                      content: (
                        <>
                          <b style={{ fontWeight: 600 }}>{JOB_STATUS[l.status].label}</b> · {l.by}
                          <div style={{ fontSize: 13, color: "#475569" }}>{fmtDateTime(l.at)}</div>
                          {l.note && <div>{l.note}</div>}
                        </>
                      ),
                    }))}
                  />
                )}
              </section>
            )}
          </div>

          <Modal
            title="Change status"
            open={changing}
            onCancel={() => setChanging(false)}
            okText="Save"
            okButtonProps={{ disabled: !newStatus }}
            onOk={async () => {
              if (!newStatus) return;
              // Completing a sent-back job always goes through QC.
              if (job.status === "SENT_BACK" && newStatus === "COMPLETED") {
                setChanging(false);
                return onReceive();
              }
              if (await run(setJobStatus(job.id, newStatus, note), "Status changed")) {
                setChanging(false);
                setNewStatus(undefined);
                setNote("");
              }
            }}
          >
            <Space orientation="vertical" style={{ width: "100%" }}>
              <Select
                placeholder="New status"
                value={newStatus}
                onChange={setNewStatus}
                style={{ width: "100%" }}
                options={JOB_STEPS.filter((s) => s !== job.status && s !== "DRAFT").map((s) => ({ value: s, label: JOB_STATUS[s].label }))}
              />
              <Input placeholder="Reason" value={note} onChange={(e) => setNote(e.target.value)} />
            </Space>
          </Modal>
        </>
      )}
    </>
  );

  if (asPage)
    return job ? (
      <Card styles={{ body: { padding: 0 } }} style={{ maxWidth: 860 }}>
        {content}
        {footer && <div style={{ padding: `12px ${pad}px`, borderTop: "1px solid #EEF2F6" }}>{footer}</div>}
      </Card>
    ) : null;
  return (
    <Drawer
      open={!!job}
      onClose={onClose}
      size={drawerSize}
      closable={false}
      styles={{ header: { display: "none" }, body: { padding: 0 }, footer: { padding: `12px ${pad}px calc(12px + env(safe-area-inset-bottom))` } }}
      footer={footer}
    >
      {content}
    </Drawer>
  );
}
