"use client";

import { useRef, useState, useTransition } from "react";
import { usePathname, useRouter } from "next/navigation";
import dayjs from "dayjs";
import { DeleteOutlined, DownOutlined, PlusOutlined } from "@ant-design/icons";
import { Alert, App, Button, Card, Col, DatePicker, Divider, Dropdown, Form, Input, InputNumber, Modal, Row, Select, Space, Typography } from "antd";
import { PhotoInput, PhotosInput, type ListPhoto, type Photo } from "@/components/PhotoInput";
import { Ledger, MasterPicker, PageHeader, useScreen } from "@/components/ui";
import type { MasterOption } from "@/lib/masters";
import { challanUrl, type ChallanPaper } from "@/lib/download";
import { today } from "@/lib/format";
import { jobNo, type JobStatus } from "@/lib/jobs";
import { estimatePieces, MAX_LUMPS_PER_LINE, piecesFrom, sumMeters } from "@/lib/validation";
import { addDesign } from "../catalogs/actions";
import { approveJob, createJob, updateJob } from "./actions";

type Catalog = {
  id: string;
  name: string;
  volume: string | null;
  fabric: string | null;
  designs: { id: string; colourName: string }[];
  /** Meters one piece takes, by part id. */
  perPiece: Record<string, string>;
};
type Line = { key: number; designId?: string; partId?: string; lumps: string[] };
/** A job being edited, with its fabric. Dates as YYYY-MM-DD. */
type EditJob = {
  id: string;
  no: number;
  status: JobStatus;
  jobberId: string;
  catalogId: string | null;
  pieces: number | null;
  dueDate: string | null;
  notes: string;
  date: string | null;
  fabricDetail: string;
  photos: ListPhoto[];
  lines: { designId: string; partId: string; lumps: string[] }[];
};

/**
 * New job: the job itself plus the fabric that goes with it (catalogue, colour/part lines, lumps).
 * With `job`, the same form edits that job: everything but the jobber (that is a transfer).
 */
export function JobForm({
  job,
  jobbers,
  catalogs,
  parts,
  canApprove,
  canAddJobber,
  canAddCatalog,
  canAddDesign,
}: {
  job?: EditJob;
  jobbers: { id: string; name: string }[];
  /** Garment parts from Masters (Top, Pant, …). */
  parts: MasterOption[];
  catalogs: Catalog[];
  canApprove: boolean;
  /** Show "Add new jobber/catalogue" at the bottom of those dropdowns. */
  canAddJobber: boolean;
  canAddCatalog: boolean;
  /** Show "Add new design" in the design dropdown (adds it to the catalogue). */
  canAddDesign: boolean;
}) {
  const router = useRouter();
  const path = usePathname();
  const { message } = App.useApp();
  const nextKey = useRef(1);
  const newLine = (): Line => ({ key: nextKey.current++, partId: parts.find((p) => p.isActive)?.id, lumps: [""] });

  const [date, setDate] = useState(job?.date ?? today);
  const [jobberId, setJobberId] = useState(job?.jobberId);
  const [catalogId, setCatalogId] = useState(job?.catalogId ?? undefined);
  const [fabricDetail, setFabricDetail] = useState(job?.fabricDetail ?? "");
  const [pieces, setPieces] = useState<number | null>(job?.pieces ?? null);
  const [dueDate, setDueDate] = useState<string | null>(job?.dueDate ?? null);
  const [notes, setNotes] = useState(job?.notes ?? "");
  const [photos, setPhotos] = useState<ListPhoto[]>(job?.photos ?? []);
  const [photosBusy, setPhotosBusy] = useState(false); // saving mid-upload would drop the rest
  const [lines, setLines] = useState<Line[]>(() => (job?.lines.length ? job.lines.map((l) => ({ ...l, key: nextKey.current++ })) : [newLine()]));
  const [focus, setFocus] = useState("");
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const [cats, setCats] = useState(catalogs);
  // "Add new design" popup: which line asked, the name typed, and any error.
  const [designFor, setDesignFor] = useState<number | null>(null);
  const [designMenu, setDesignMenu] = useState<number | null>(null); // whose design dropdown is open
  const [designName, setDesignName] = useState("");
  const [designPhoto, setDesignPhoto] = useState<Photo>(null);
  const [designPhotoBusy, setDesignPhotoBusy] = useState(false);
  const [designError, setDesignError] = useState("");
  const [savingDesign, setSavingDesign] = useState(false);
  // save = save only (a new job stays a draft); challan = approve, open the challan PDF in a new tab,
  // then back to the Job Work list.
  const [mode, setMode] = useState<"save" | "approve" | "challan">("save");
  // Approving is offered for new jobs and drafts; an approved job just saves.
  const draft = !job || job.status === "DRAFT";

  const catalog = cats.find((c) => c.id === catalogId);
  const { phone } = useScreen();
  const grandTotal = sumMeters(lines.flatMap((l) => l.lumps));
  const estimate = catalog ? estimatePieces(lines, catalog.perPiece) : null;
  // A part with the fabric one piece takes in this catalogue, e.g. "Kurta (2.5m / piece)", so meters can be worked out.
  const partLabel = (id?: string) => {
    const p = parts.find((x) => x.id === id);
    const m = p && Number(catalog?.perPiece[p.id]);
    return p && (m ? `${p.name} (${m}m / piece)` : p.name);
  };
  const partOptions = parts.map((p) => ({ ...p, name: partLabel(p.id)! }));
  const linePieces = (l: Line) => (l.partId ? piecesFrom(l.lumps, catalog?.perPiece[l.partId]) : null);

  function pickCatalog(id?: string) {
    const prev = catalog?.fabric ?? "";
    setCatalogId(id);
    if (!fabricDetail || fabricDetail === prev) setFabricDetail(cats.find((c) => c.id === id)?.fabric ?? "");
    setLines((ls) => ls.map((l) => ({ ...l, designId: undefined })));
  }

  const updateLine = (key: number, patch: Partial<Line>) =>
    setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));

  function addLump(l: Line) {
    if (l.lumps.length >= MAX_LUMPS_PER_LINE) return;
    updateLine(l.key, { lumps: [...l.lumps, ""] });
    setFocus(`${l.key}:${l.lumps.length}`);
  }

  // Last row of a dropdown: opens that page's "new" drawer, which returns here once saved or closed.
  const addNew = (label: string, hrefOrAction: string | (() => void)) =>
    function AddNewFooter(menu: React.ReactElement) {
      const go = typeof hrefOrAction === "string" ? () => router.push(`${hrefOrAction}?new=1&back=${path}`) : hrefOrAction;
      return (
        <>
          {menu}
          <Divider style={{ margin: "4px 0" }} />
          <Button type="link" block icon={<PlusOutlined />} style={{ justifyContent: "flex-start" }} onClick={go}>
            {label}
          </Button>
        </>
      );
    };

  async function saveDesign() {
    if (!catalog || designFor === null || designPhotoBusy) return;
    setSavingDesign(true);
    const res = await addDesign(catalog.id, designName, designPhoto).catch(() => ({ error: "Could not save. Check your connection and try again.", design: undefined }));
    setSavingDesign(false);
    if (res.error || !res.design) return setDesignError(res.error ?? "Could not save the design");
    const d = res.design;
    setCats((cs) =>
      cs.map((c) =>
        c.id !== catalog.id || c.designs.some((x) => x.id === d.id)
          ? c
          : { ...c, designs: [...c.designs, d].sort((a, b) => a.colourName.localeCompare(b.colourName)) },
      ),
    );
    updateLine(designFor, { designId: d.id });
    setDesignFor(null);
  }

  function submit(m: "save" | "approve" | "challan", paper: ChallanPaper = "plain") {
    setError("");
    setMode(m);
    // The challan opens in a new tab. Open it now, during the click: browsers block tabs opened after the save.
    const tab = m === "challan" ? window.open("", "_blank") : null;
    tab?.document.write("Preparing the challan…");
    const fail = (msg: string) => {
      tab?.close();
      setError(msg);
    };
    start(async () => {
      const input = {
        pieces,
        dueDate,
        notes,
        date,
        jobberId,
        catalogId,
        fabricDetail,
        photos,
        // Blank lump boxes are ignored; the server recomputes everything anyway.
        lines: lines.map((l) => ({ designId: l.designId, partId: l.partId, lumps: l.lumps.filter((m) => m.trim()) })),
      };
      const res = job ? await updateJob(job.id, input) : await createJob(input);
      if (res.error) return fail(res.error);
      // Saved as a draft either way; approving is its own step so a failed approval keeps the draft.
      const approved = m === "save" ? {} : await approveJob(res.id!);
      if (approved.error) return fail(`Saved as a draft, but not approved: ${approved.error}`);
      if (m !== "challan") {
        if (job) message.success("Job updated");
        return router.push(`/jobs?view=${res.id}`);
      }
      if (tab) {
        tab.location.href = new URL(challanUrl(res.id!, paper), location.href).href;
        message.success("Job approved; challan opened in a new tab");
        return router.push("/jobs");
      }
      // The browser blocked the new tab: open the job, whose challan buttons are plain links.
      message.warning("Job approved. Open the challan from here.");
      router.push(`/jobs?view=${res.id}`);
    });
  }

  return (
    <>
      <PageHeader
        title={job ? `Edit ${jobNo(job.no)}` : "New job"}
        subtitle={
          job
            ? "Change anything except the jobber. To give the work to another jobber, use Transfer."
            : canApprove
              ? "Work and fabric given to a jobber. A draft stays with the office; approve it to assign the jobber."
              : "Work and fabric given to a jobber. Saved as a draft; an admin approves it before it reaches the jobber."
        }
        breadcrumbs={
          job
            ? [{ label: "Job Work", href: "/jobs" }, { label: jobNo(job.no), href: `/jobs/${job.id}` }, { label: "Edit" }]
            : [{ label: "Job Work", href: "/jobs" }, { label: "New job" }]
        }
      />

      <Card style={{ marginBottom: 16 }}>
        <Form layout="vertical">
          <Row gutter={12}>
            <Col xs={12} md={6}>
              <Form.Item label="Date" required>
                <DatePicker
                  inputReadOnly
                  style={{ width: "100%" }}
                  format="DD MMM YYYY"
                  allowClear={false}
                  value={dayjs(date)}
                  onChange={(d) => d && setDate(d.format("YYYY-MM-DD"))}
                />
              </Form.Item>
            </Col>
            <Col xs={12} md={6}>
              <Form.Item label="Due date">
                <DatePicker
                  inputReadOnly
                  style={{ width: "100%" }}
                  format="DD MMM YYYY"
                  value={dueDate ? dayjs(dueDate) : null}
                  onChange={(d) => setDueDate(d ? d.format("YYYY-MM-DD") : null)}
                />
              </Form.Item>
            </Col>
            <Col xs={24} md={12}>
              <Form.Item label="Jobber" required extra={job ? "To give this job to another jobber, use Transfer." : undefined}>
                <Select
                  showSearch
                  optionFilterProp="label"
                  placeholder="Select jobber"
                  disabled={!!job}
                  value={jobberId}
                  onChange={setJobberId}
                  options={jobbers.map((j) => ({ value: j.id, label: j.name }))}
                  popupRender={canAddJobber ? addNew("Add new jobber", "/jobbers") : undefined}
                />
              </Form.Item>
            </Col>
            <Col xs={24} md={12}>
              <Form.Item label="Catalogue" required>
                <Select
                  showSearch
                  optionFilterProp="label"
                  placeholder="Select catalogue"
                  value={catalogId}
                  onChange={pickCatalog}
                  options={cats.map((c) => ({ value: c.id, label: `${c.name} ${c.volume ?? ""}`.trim() }))}
                  popupRender={canAddCatalog ? addNew("Add new catalogue", "/catalogs") : undefined}
                />
              </Form.Item>
            </Col>
            <Col xs={24} md={12}>
              <Form.Item
                label="Pieces"
                extra={
                  estimate !== null && (
                    <span>
                      Estimated from fabric: {estimate.toLocaleString("en-IN")}
                      {pieces !== estimate && (
                        <Button type="link" size="small" style={{ paddingInline: 4, height: "auto" }} onClick={() => setPieces(estimate)}>
                          Use
                        </Button>
                      )}
                    </span>
                  )
                }
              >
                <InputNumber min={1} style={{ width: "100%" }} placeholder="e.g. 1000" inputMode="numeric" value={pieces} onChange={setPieces} />
              </Form.Item>
            </Col>
            <Col xs={24}>
              <Form.Item label="Fabric detail">
                <Input value={fabricDetail} onChange={(e) => setFabricDetail(e.target.value)} />
              </Form.Item>
            </Col>
          </Row>
        </Form>
      </Card>

      {lines.map((l, li) => (
        <Card
          key={l.key}
          size="small"
          title={[catalog?.designs.find((d) => d.id === l.designId)?.colourName ?? `Line ${li + 1}`, partLabel(l.partId)].filter(Boolean).join(" · ")}
          style={{ marginBottom: 16 }}
          extra={
            <Space>
              <Typography.Text type="secondary">
                {l.lumps.filter((m) => m.trim()).length} lumps · <Ledger>{sumMeters(l.lumps)} m</Ledger>
                {linePieces(l) !== null && <> · ≈ {linePieces(l)!.toLocaleString("en-IN")} pcs</>}
              </Typography.Text>
              {lines.length > 1 && (
                <Button type="text" danger size="small" icon={<DeleteOutlined />} onClick={() => setLines(lines.filter((x) => x.key !== l.key))} />
              )}
            </Space>
          }
        >
          <Row gutter={12} style={{ marginBottom: 12 }}>
            <Col xs={24} md={12}>
              <Select
                style={{ width: "100%" }}
                placeholder={catalog ? "Design colour" : "Pick a catalogue first"}
                disabled={!catalog}
                value={l.designId}
                open={designMenu === l.key}
                onOpenChange={(o) => setDesignMenu(o ? l.key : null)}
                onChange={(designId) => updateLine(l.key, { designId })}
                options={catalog?.designs.map((d) => ({ value: d.id, label: d.colourName }))}
                popupRender={
                  canAddDesign
                    ? addNew("Add new design", () => {
                        setDesignMenu(null); // not left open behind the popup
                        setDesignName("");
                        setDesignPhoto(null);
                        setDesignPhotoBusy(false);
                        setDesignError("");
                        setDesignFor(l.key);
                      })
                    : undefined
                }
              />
            </Col>
            <Col xs={24} md={12}>
              <MasterPicker options={partOptions} value={l.partId} onChange={(partId) => updateLine(l.key, { partId })} />
            </Col>
          </Row>

          {/* Lumps as grey tiles, four to a row on a phone; the last tile adds one more. */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(76px, 1fr))", gap: 8 }}>
            {l.lumps.map((m, i) => (
              <Input
                key={i}
                prefix={<span style={{ fontSize: 11, color: "#94A3B8" }}>{i + 1}</span>}
                inputMode="decimal"
                placeholder="m"
                aria-label={`Lump ${i + 1} meters`}
                variant="filled"
                className="ledger"
                style={{ height: 44 }}
                autoFocus={focus === `${l.key}:${i}`}
                value={m}
                onChange={(e) =>
                  updateLine(l.key, { lumps: l.lumps.map((x, j) => (j === i ? e.target.value.replace(/[^\d.]/g, "") : x)) })
                }
                onPressEnter={() => i === l.lumps.length - 1 && addLump(l)}
                suffix={
                  l.lumps.length > 1 && (
                    <DeleteOutlined
                      style={{ color: "#CBD5E1", fontSize: 11 }}
                      onClick={() => updateLine(l.key, { lumps: l.lumps.filter((_, j) => j !== i) })}
                    />
                  )
                }
              />
            ))}
            <Button type="dashed" style={{ height: 44, color: "#0369A1" }} onClick={() => addLump(l)}>
              + Lump
            </Button>
          </div>
        </Card>
      ))}

      <Button type="link" style={{ paddingInline: 0, marginBottom: 16, fontSize: 15 }} onClick={() => setLines([...lines, newLine()])}>
        + Add colour / part
      </Button>

      <Card title="Photos and remarks" style={{ marginBottom: 16 }}>
        <Form layout="vertical">
          <Form.Item label="Design photos">
            <PhotosInput value={photos} onChange={setPhotos} onBusy={setPhotosBusy} />
          </Form.Item>
          <Form.Item label="Remarks" style={{ marginBottom: 0 }}>
            <Input.TextArea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </Form.Item>
        </Form>
      </Card>

      <Modal
        title={`Add design to ${catalog ? `${catalog.name} ${catalog.volume ?? ""}`.trim() : "catalogue"}`}
        open={designFor !== null}
        onCancel={() => setDesignFor(null)}
        onOk={saveDesign}
        okText="Add design"
        confirmLoading={savingDesign}
        okButtonProps={{ disabled: !designName.trim() || designPhotoBusy }}
        destroyOnHidden
      >
        <Form layout="vertical" component="div">
          <Form.Item label="Design colour" required help={designError || "Also added to the catalogue."} validateStatus={designError ? "error" : undefined}>
            <Input autoFocus maxLength={50} placeholder="e.g. Green" value={designName} onChange={(e) => setDesignName(e.target.value)} onPressEnter={saveDesign} />
          </Form.Item>
          <Form.Item label="Design photo" extra="Optional. Saved to the catalogue's photos." style={{ marginBottom: 0 }}>
            <PhotoInput value={designPhoto} onChange={setDesignPhoto} onBusy={setDesignPhotoBusy} />
          </Form.Item>
        </Form>
      </Modal>

      {error && <Alert type="error" showIcon title={error} style={{ marginBottom: 12 }} />}
      {/* Sticky footer: the running total and the one Save button. */}
      <div
        style={{
          position: "sticky",
          bottom: 0,
          zIndex: 5,
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          gap: phone ? 8 : 12,
          padding: "12px 16px",
          background: "#FFFFFF",
          border: "1px solid #EEF2F6",
          borderRadius: 12,
          boxShadow: "0 -4px 16px rgba(15,23,42,0.06)",
        }}
      >
        <div style={{ flex: phone ? "1 1 100%" : 1, display: "flex", flexDirection: "column" }}>
          <span style={{ fontSize: 14, color: "#475569" }}>
            Total · {lines.reduce((n, l) => n + l.lumps.filter((m) => m.trim()).length, 0)} lumps
            {estimate !== null && ` · ≈ ${estimate.toLocaleString("en-IN")} pcs`}
          </span>
          <span style={{ fontSize: 20 }}>
            <Ledger>{grandTotal} m</Ledger>
          </span>
        </div>
        {!phone && (
          <Button onClick={() => router.back()} style={{ height: 48 }}>
            Cancel
          </Button>
        )}
        <Button
          type={canApprove && draft ? "default" : "primary"}
          loading={pending && mode === "save"}
          disabled={pending || photosBusy}
          onClick={() => submit("save")}
          style={{ height: 48, paddingInline: phone ? 12 : 20, fontSize: 15, flex: phone ? 1 : undefined }}
        >
          {!draft ? "Save" : phone ? "Draft" : "Save as draft"}
        </Button>
        {canApprove && draft && (
          <>
            <Button
              loading={pending && mode === "approve"}
              disabled={pending || photosBusy}
              onClick={() => submit("approve")}
              style={{ height: 48, paddingInline: phone ? 12 : 20, fontSize: 15, flex: phone ? 1 : undefined }}
            >
              {phone ? "Approve" : "Save & approve"}
            </Button>
            {/* Asks which challan: our own header on blank paper, or the pre-printed letterhead pad. */}
            <Dropdown
              trigger={["click"]}
              placement="topRight"
              disabled={pending || photosBusy}
              menu={{
                items: [
                  { key: "plain", label: "Challan with our header (blank paper)" },
                  { key: "printed", label: "Challan for printed letterhead paper" },
                ],
                onClick: ({ key }) => submit("challan", key as ChallanPaper),
              }}
            >
              <Button
                type="primary"
                loading={pending && mode === "challan"}
                style={{ height: 48, paddingInline: phone ? 12 : 24, fontSize: 15, flex: phone ? 1.4 : undefined }}
              >
                {phone ? "Approve + challan" : "Approve & download challan"} <DownOutlined />
              </Button>
            </Dropdown>
          </>
        )}
      </div>
    </>
  );
}
