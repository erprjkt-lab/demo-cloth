"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { EyeOutlined, PlusOutlined } from "@ant-design/icons";
import { Alert, Button, Checkbox, Form, Input, Modal, Select, Tag } from "antd";
import type { TableColumnsType } from "antd";
import { DataTable, Ledger, PageHeader, useRun } from "@/components/ui";
import { transferJob } from "./actions";

type Option = { value: string; label: string };
type JobOption = Option & { jobberId: string; challans: number };
type Row = {
  id: string;
  at: string;
  what: { kind: "job" | "challan"; id: string; no: string } | null;
  from: string;
  to: string;
  type: "FULL" | "PARTIAL" | "JOB";
  note: string | null;
  by: string;
};

const TYPE_TAG = { JOB: { label: "Job", color: "gold" }, FULL: { label: "Fabric", color: "blue" }, PARTIAL: { label: "Selected lumps", color: "purple" } };
// Older fabric-only transfers have no page of their own any more.
const hrefOf = (w: NonNullable<Row["what"]>) => (w.kind === "job" ? `/jobs?view=${w.id}` : undefined);

export function TransfersClient({
  rows,
  jobs,
  jobbers,
  canWrite,
  initialJobId,
}: {
  rows: Row[];
  jobs: JobOption[];
  jobbers: Option[];
  canWrite: boolean;
  initialJobId?: string;
}) {
  const run = useRun();
  const startJob = jobs.some((j) => j.value === initialJobId) ? initialJobId : undefined;
  const [open, setOpen] = useState(false);
  // Opened after hydration: a modal rendered open on the server doesn't match the client.
  useEffect(() => {
    if (startJob) setOpen(true);
  }, [startJob]);
  const [saving, setSaving] = useState(false);
  const [form] = Form.useForm();
  const jobId = Form.useWatch("jobWorkId", form);
  const job = jobs.find((j) => j.value === jobId);

  async function submit() {
    const v = await form.validateFields();
    setSaving(true);
    const ok = await run(transferJob(v), "Job transferred");
    setSaving(false);
    if (ok) {
      setOpen(false);
      form.resetFields();
      // Drop ?job= without a navigation, so the refresh useRun already did keeps the new row.
      window.history.replaceState(null, "", "/transfers");
    }
  }

  const columns: TableColumnsType<Row> = [
    { title: "When", dataIndex: "at" },
    {
      title: "Job",
      dataIndex: "what",
      render: (w: Row["what"]) => {
        const href = w && hrefOf(w);
        return !w ? "—" : href ? <Link href={href}><Ledger>{w.no}</Ledger></Link> : <Ledger>{w.no}</Ledger>;
      },
    },
    { title: "Type", dataIndex: "type", render: (t: Row["type"]) => <Tag color={TYPE_TAG[t].color}>{TYPE_TAG[t].label}</Tag> },
    { title: "From", dataIndex: "from" },
    { title: "To", dataIndex: "to" },
    { title: "Note", dataIndex: "note", responsive: ["md"], render: (n) => n ?? "—" },
    { title: "By", dataIndex: "by", responsive: ["lg"] },
  ];

  return (
    <>
      <PageHeader
        title="Job Transfer"
        subtitle="Move a job, with its fabric, to another jobber"
        breadcrumbs={[{ label: "Home", href: "/" }, { label: "Job Transfer" }]}
        actions={
          canWrite && (
            <Button type="primary" icon={<PlusOutlined />} onClick={() => setOpen(true)}>
              New Transfer
            </Button>
          )
        }
      />
      <DataTable<Row>
        fill
        columns={columns}
        data={rows}
        totalLabel="transfers"
        search={(r) => `${r.what?.no ?? ""} ${r.from} ${r.to} ${r.note ?? ""}`}
        searchPlaceholder="Search job or jobber"
        actions={(r) => [{ key: "view", label: "View", icon: <EyeOutlined />, hidden: !(r.what && hrefOf(r.what)), href: r.what ? hrefOf(r.what) : undefined }]}
      />

      <Modal
        title="New Transfer"
        open={open}
        okText="Transfer Job"
        confirmLoading={saving}
        onOk={submit}
        onCancel={() => {
          setOpen(false);
          if (startJob) window.history.replaceState(null, "", "/transfers");
        }}
        destroyOnHidden
      >
        <Form form={form} layout="vertical" initialValues={{ jobWorkId: startJob, moveChallans: true }}>
            <Form.Item name="jobWorkId" label="Job" rules={[{ required: true, message: "Pick the job" }]}>
              <Select showSearch optionFilterProp="label" placeholder="Pick the job to move" options={jobs} />
            </Form.Item>
            <Form.Item name="toJobberId" label="Move to jobber" rules={[{ required: true, message: "Pick the new jobber" }]}>
              <Select
                showSearch
                optionFilterProp="label"
                placeholder="Select jobber"
                options={jobbers.filter((j) => j.value !== job?.jobberId)}
              />
            </Form.Item>
            <Form.Item name="moveChallans" valuePropName="checked" style={{ marginBottom: 8 }}>
              <Checkbox disabled={!job?.challans}>
                Move the fabric too
              </Checkbox>
            </Form.Item>
            <Form.Item name="note" label="Note">
              <Input maxLength={200} placeholder="Why it's moving (optional)" />
            </Form.Item>
            <Alert type="info" showIcon title="The new jobber starts from Assigned and confirms Fabric received when the fabric reaches them." />
          </Form>
      </Modal>
    </>
  );
}
