"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { EyeOutlined, PlusOutlined } from "@ant-design/icons";
import { Alert, Button, Checkbox, Form, Input, InputNumber, Modal, Segmented, Select, Spin, Tag } from "antd";
import type { TableColumnsType } from "antd";
import { DataTable, Ledger, PageHeader, useRun } from "@/components/ui";
import { sumMeters } from "@/lib/validation";
import { getTransferFabric, transferJob } from "./actions";

type Option = { value: string; label: string };
type Fabric = NonNullable<Awaited<ReturnType<typeof getTransferFabric>>>;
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
  // Whole job, or some of its lumps (picked one by one, or a whole colour / part at once).
  const [mode, setMode] = useState<"whole" | "some">("whole");
  const [fabric, setFabric] = useState<Fabric | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [pickError, setPickError] = useState("");
  useEffect(() => {
    setFabric(null);
    setPicked(new Set());
    if (!jobId || mode !== "some") return;
    let live = true;
    getTransferFabric(jobId).then((f) => live && setFabric(f));
    return () => {
      live = false;
    };
  }, [jobId, mode]);
  const toggle = (ids: string[], on: boolean) => {
    setPickError("");
    setPicked((p) => {
      const next = new Set(p);
      for (const id of ids) if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  };
  const all = fabric?.lines.flatMap((l) => l.lumps) ?? [];
  const moving = all.filter((x) => picked.has(x.id));
  const keeping = all.filter((x) => !picked.has(x.id));
  const some = mode === "some";

  function close() {
    setOpen(false);
    setMode("whole");
    setPickError("");
    form.resetFields();
  }

  async function submit() {
    const v = await form.validateFields();
    if (some && !picked.size) return setPickError("Pick the lumps to move");
    setSaving(true);
    const ok = await run(
      transferJob({ ...v, lumpIds: some ? [...picked] : [], pieces: some ? v.pieces : null }),
      some && keeping.length ? "Lumps moved to a new job" : "Job transferred",
    );
    setSaving(false);
    if (ok) {
      close();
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
        subtitle="Move a job, or some of its fabric, to another jobber"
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
        okText={some && picked.size ? `Move ${picked.size} ${picked.size === 1 ? "lump" : "lumps"}` : "Transfer Job"}
        confirmLoading={saving}
        onOk={submit}
        onCancel={() => {
          close();
          if (startJob) window.history.replaceState(null, "", "/transfers");
        }}
        width={some ? 680 : undefined}
        centered
        // Long lump lists scroll inside; the title and the Transfer button stay in view.
        styles={{ body: { maxHeight: "calc(100dvh - 200px)", overflowY: "auto", scrollbarWidth: "thin", marginRight: -12, paddingRight: 12 } }}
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
            <Form.Item label="What to move">
              <Segmented
                block
                value={mode}
                onChange={(v) => setMode(v as "whole" | "some")}
                options={[
                  { value: "whole", label: "Whole job" },
                  { value: "some", label: "Some lumps", disabled: !job?.challans },
                ]}
              />
            </Form.Item>
            {!some && (
              <Form.Item name="moveChallans" valuePropName="checked" style={{ marginBottom: 8 }}>
                <Checkbox disabled={!job?.challans}>Move the fabric too</Checkbox>
              </Form.Item>
            )}
            {some && (
              <Form.Item
                label="Lumps to move"
                required
                validateStatus={pickError ? "error" : undefined}
                help={pickError || (picked.size ? `Moving ${moving.length} lumps · ${sumMeters(moving.map((x) => x.meters))} m. Keeping ${keeping.length} lumps · ${sumMeters(keeping.map((x) => x.meters))} m.` : "Tick a colour / part to take all of it, or tap single lumps.")}
              >
                {!fabric ? (
                  <Spin />
                ) : !fabric.lines.length ? (
                  <Alert type="warning" showIcon title="This job has no fabric left with its jobber." />
                ) : (
                  fabric.lines.map((l) => {
                    const ids = l.lumps.map((x) => x.id);
                    const n = ids.filter((id) => picked.has(id)).length;
                    return (
                      <div key={l.id} style={{ border: "1px solid #E2E8F0", borderRadius: 8, padding: "8px 10px", marginBottom: 8 }}>
                        <Checkbox checked={n === ids.length} indeterminate={n > 0 && n < ids.length} onChange={(e) => toggle(ids, e.target.checked)}>
                          <b>
                            {l.design} · {l.part}
                          </b>{" "}
                          <span style={{ color: "#64748B" }}>
                            {l.lumps.length} lumps · <Ledger>{sumMeters(l.lumps.map((x) => x.meters))} m</Ledger>
                          </span>
                        </Checkbox>
                        <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 8 }}>
                          {l.lumps.map((x, i) => (
                            <Tag.CheckableTag
                              key={x.id}
                              checked={picked.has(x.id)}
                              onChange={(on) => toggle([x.id], on)}
                              style={{ margin: 0, fontSize: 14, padding: "3px 8px", border: "1px solid #CBD5E1" }}
                            >
                              <span style={{ opacity: 0.6, fontSize: 11 }}>{i + 1}</span> <Ledger>{x.meters}</Ledger>
                            </Tag.CheckableTag>
                          ))}
                        </div>
                      </div>
                    );
                  })
                )}
              </Form.Item>
            )}
            {some && (
              <Form.Item
                name="pieces"
                label="Pieces for the new job"
                extra={fabric?.pieces ? `Taken off this job's ${fabric.pieces} pieces. Leave blank to keep them all here.` : "Optional."}
              >
                <InputNumber min={1} max={fabric?.pieces ? fabric.pieces - 1 : undefined} precision={0} style={{ width: "100%" }} />
              </Form.Item>
            )}
            <Form.Item name="note" label="Note">
              <Input maxLength={200} placeholder="Why it's moving (optional)" />
            </Form.Item>
            <Alert
              type="info"
              showIcon
              title={
                some
                  ? "The picked lumps go to a new job for the new jobber, with its own challan. This job keeps the rest and its status."
                  : "The new jobber starts from Assigned and confirms Fabric received when the fabric reaches them."
              }
            />
          </Form>
      </Modal>
    </>
  );
}
