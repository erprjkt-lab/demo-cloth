"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import dayjs from "dayjs";
import { DeleteOutlined } from "@ant-design/icons";
import { Alert, Button, Card, Col, DatePicker, Form, Input, InputNumber, Row, Select, Space, Typography } from "antd";
import { PhotoInput, type Photo } from "@/components/PhotoInput";
import { Ledger, MasterPicker, PageHeader, useScreen } from "@/components/ui";
import type { MasterOption } from "@/lib/masters";
import { today } from "@/lib/format";
import { estimatePieces, MAX_LUMPS_PER_LINE, piecesFrom, sumMeters } from "@/lib/validation";
import { approveJob, createJob } from "./actions";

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

/** New job: the job itself plus the fabric that goes with it (catalogue, colour/part lines, lumps). */
export function JobForm({
  jobbers,
  catalogs,
  parts,
  canApprove,
}: {
  jobbers: { id: string; name: string }[];
  /** Garment parts from Masters (Top, Pant, …). */
  parts: MasterOption[];
  catalogs: Catalog[];
  canApprove: boolean;
}) {
  const router = useRouter();
  const nextKey = useRef(1);
  const newLine = (): Line => ({ key: nextKey.current++, partId: parts.find((p) => p.isActive)?.id, lumps: [""] });

  const [date, setDate] = useState(today);
  const [title, setTitle] = useState("");
  const [jobberId, setJobberId] = useState<string>();
  const [catalogId, setCatalogId] = useState<string>();
  const [fabricDetail, setFabricDetail] = useState("");
  const [pieces, setPieces] = useState<number | null>(null);
  const [dueDate, setDueDate] = useState<string | null>(null);
  const [notes, setNotes] = useState("");
  const [photo, setPhoto] = useState<Photo>(null);
  const [lines, setLines] = useState<Line[]>(() => [newLine()]);
  const [focus, setFocus] = useState("");
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const [mode, setMode] = useState<"draft" | "approve">("draft");

  const catalog = catalogs.find((c) => c.id === catalogId);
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
    if (!fabricDetail || fabricDetail === prev) setFabricDetail(catalogs.find((c) => c.id === id)?.fabric ?? "");
    setLines((ls) => ls.map((l) => ({ ...l, designId: undefined })));
  }

  const updateLine = (key: number, patch: Partial<Line>) =>
    setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));

  function addLump(l: Line) {
    if (l.lumps.length >= MAX_LUMPS_PER_LINE) return;
    updateLine(l.key, { lumps: [...l.lumps, ""] });
    setFocus(`${l.key}:${l.lumps.length}`);
  }

  function submit(m: "draft" | "approve") {
    setError("");
    setMode(m);
    start(async () => {
      const res = await createJob({
        title,
        pieces,
        dueDate,
        notes,
        date,
        jobberId,
        catalogId,
        fabricDetail,
        designPhotoUrl: photo?.url ?? null,
        designPhotoId: photo?.publicId ?? null,
        // Blank lump boxes are ignored; the server recomputes everything anyway.
        lines: lines.map((l) => ({ designId: l.designId, partId: l.partId, lumps: l.lumps.filter((m) => m.trim()) })),
      });
      if (res.error) return setError(res.error);
      // Saved as a draft either way; approving is its own step so a failed approval keeps the draft.
      const approved = m === "approve" ? await approveJob(res.id!) : {};
      if (approved.error) return setError(`Saved as a draft, but not approved: ${approved.error}`);
      router.push(`/jobs?view=${res.id}`);
    });
  }

  return (
    <>
      <PageHeader
        title="New job"
        subtitle={
          canApprove
            ? "Work and fabric given to a jobber. A draft stays with the office; approve it to assign the jobber."
            : "Work and fabric given to a jobber. Saved as a draft; an admin approves it before it reaches the jobber."
        }
        breadcrumbs={[{ label: "Job Work", href: "/jobs" }, { label: "New job" }]}
      />

      <Card style={{ marginBottom: 16 }}>
        <Form layout="vertical">
          <Row gutter={12}>
            <Col xs={24} md={12}>
              <Form.Item label="Job title" required>
                <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Sajni Vol 2 · Green tops" />
              </Form.Item>
            </Col>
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
              <Form.Item label="Jobber" required>
                <Select
                  showSearch
                  optionFilterProp="label"
                  placeholder="Select jobber"
                  value={jobberId}
                  onChange={setJobberId}
                  options={jobbers.map((j) => ({ value: j.id, label: j.name }))}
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
                  options={catalogs.map((c) => ({ value: c.id, label: `${c.name} ${c.volume ?? ""}`.trim() }))}
                />
              </Form.Item>
            </Col>
            <Col xs={24} md={6}>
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
            <Col xs={24} md={18}>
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
                onChange={(designId) => updateLine(l.key, { designId })}
                options={catalog?.designs.map((d) => ({ value: d.id, label: d.colourName }))}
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

      <Card title="Photo and remarks" style={{ marginBottom: 16 }}>
        <Form layout="vertical">
          <Form.Item label="Design photo">
            <PhotoInput value={photo} onChange={setPhoto} />
          </Form.Item>
          <Form.Item label="Remarks" style={{ marginBottom: 0 }}>
            <Input.TextArea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </Form.Item>
        </Form>
      </Card>

      {error && <Alert type="error" showIcon title={error} style={{ marginBottom: 12 }} />}
      {/* Sticky footer: the running total and the one Save button. */}
      <div
        style={{
          position: "sticky",
          bottom: 0,
          zIndex: 5,
          display: "flex",
          alignItems: "center",
          gap: 16,
          padding: "12px 16px",
          background: "#FFFFFF",
          border: "1px solid #EEF2F6",
          borderRadius: 12,
          boxShadow: "0 -4px 16px rgba(15,23,42,0.06)",
        }}
      >
        <div style={{ flex: 1, display: "flex", flexDirection: "column" }}>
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
          type={canApprove ? "default" : "primary"}
          loading={pending && mode === "draft"}
          disabled={pending}
          onClick={() => submit("draft")}
          style={{ height: 48, paddingInline: phone ? 14 : 20, fontSize: 15 }}
        >
          Save as draft
        </Button>
        {canApprove && (
          <Button
            type="primary"
            loading={pending && mode === "approve"}
            disabled={pending}
            onClick={() => submit("approve")}
            style={{ height: 48, paddingInline: phone ? 14 : 24, fontSize: 15 }}
          >
            Save & approve
          </Button>
        )}
      </div>
    </>
  );
}
