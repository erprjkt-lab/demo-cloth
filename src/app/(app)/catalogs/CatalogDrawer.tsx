"use client";

import { useEffect, useState } from "react";
import { DeleteOutlined, PlusOutlined } from "@ant-design/icons";
import { Alert, App, Button, Col, Divider, Drawer, Form, Input, InputNumber, Modal, Row, Select, Space, Typography } from "antd";
import { PhotosInput, type ListPhoto } from "@/components/PhotoInput";
import { MasterPicker, useRun, useDrawerSize } from "@/components/ui";
import type { MasterOption } from "@/lib/masters";
import { SIZE_LABEL, SIZES } from "@/lib/validation";
import { addPart, saveCatalog } from "./actions";

export type CatalogInput = {
  id: string;
  name: string;
  volume: string | null;
  code: string | null;
  fabric: string | null;
  typeId: string;
  typeName: string;
  piecesPerDesign: number | null;
  designs: { id: string; colourName: string }[];
  sizes: Partial<Record<(typeof SIZES)[number], number>>;
  /** Meters of fabric one piece takes, keyed by part id. */
  perPiece: Record<string, number>;
  /** In order; the first is the thumbnail. */
  photos: ListPhoto[];
};

/** Create (catalog = null) or edit a catalogue. open = catalog !== undefined. */
export function CatalogDrawer({
  catalog,
  types,
  parts,
  onClose,
}: {
  catalog: CatalogInput | null | undefined;
  /** Catalogue types from Masters. */
  types: MasterOption[];
  /** Garment parts from Masters (Top, Pant, …). */
  parts: MasterOption[];
  onClose: () => void;
}) {
  const run = useRun();
  const { message } = App.useApp();
  const [form] = Form.useForm();
  // Parts added from the popup show up straight away, before the page data refreshes.
  const [added, setAdded] = useState<MasterOption[]>([]);
  const allParts = [...parts, ...added.filter((a) => !parts.some((p) => p.id === a.id))];
  const rows: { partId?: string; meters?: number }[] = Form.useWatch("perPiece", form) ?? [];
  const [adding, setAdding] = useState<number | null>(null); // row the new part goes into
  const [newPart, setNewPart] = useState("");
  const [addingBusy, setAddingBusy] = useState(false);

  async function saveNewPart() {
    setAddingBusy(true);
    const res = await addPart(newPart);
    setAddingBusy(false);
    if (res.error) return message.error(res.error);
    const part = res.part!;
    setAdded((a) => [...a.filter((x) => x.id !== part.id), part]);
    if (adding !== null) form.setFieldValue(["perPiece", adding, "partId"], part.id);
    message.success(`${part.name} added`);
    setAdding(null);
    setNewPart("");
  }
  const [saving, setSaving] = useState(false);
  const designs = Form.useWatch("designs", form) ?? [];
  const perDesign = Form.useWatch("piecesPerDesign", form) ?? 0;
  const sizes = Form.useWatch("sizes", form) ?? {};
  const ratioSum = SIZES.reduce((a, s) => a + (Number(sizes[s]) || 0), 0);

  useEffect(() => {
    if (catalog === undefined) return;
    form.resetFields();
    form.setFieldsValue(
      catalog
        ? { ...catalog, perPiece: Object.entries(catalog.perPiece).map(([partId, meters]) => ({ partId, meters })) }
        : { typeId: types.find((t) => t.isActive)?.id, designs: [{ colourName: "" }], sizes: {}, perPiece: [{}], photos: [] },
    );
  }, [catalog, form, types]);

  async function submit() {
    await form.validateFields();
    // validateFields only returns fields that have an input; the designs' ids don't, and without
    // them the server sees every existing colour as removed (and Red, used on jobs, as an error).
    const v = form.getFieldsValue(true);
    setSaving(true);
    const ok = await run(
      saveCatalog(catalog?.id ?? null, {
        ...v,
        sizes: Object.fromEntries(SIZES.map((s) => [s, v.sizes?.[s] ?? 0])),
        // Half-filled rows are skipped.
        perPiece: ((v.perPiece ?? []) as { partId?: string; meters?: number }[])
          .filter((r) => r.partId && r.meters)
          .map((r) => ({ partId: r.partId, meters: String(r.meters) })),
        photos: v.photos ?? [],
      }),
      catalog ? "Catalogue updated" : "Catalogue created",
    );
    setSaving(false);
    if (ok) onClose();
  }

  return (
    <Drawer
      title={catalog ? `Edit ${catalog.name}` : "New Catalogue"}
      open={catalog !== undefined}
      onClose={onClose}
      size={useDrawerSize(640)}
      footer={
        <Space style={{ width: "100%", justifyContent: "flex-end" }}>
          <Button onClick={onClose}>Cancel</Button>
          <Button type="primary" loading={saving} onClick={submit}>
            Submit
          </Button>
        </Space>
      }
    >
      <Form form={form} layout="vertical">
        <Row gutter={12}>
          <Col xs={24} md={12}>
            <Form.Item name="name" label="Catalogue name" rules={[{ required: true, message: "Enter a name" }]}>
              <Input placeholder="e.g. Sajni" />
            </Form.Item>
          </Col>
          <Col xs={12} md={6}>
            <Form.Item name="volume" label="Volume">
              <Input placeholder="Vol 2" />
            </Form.Item>
          </Col>
          <Col xs={12} md={6}>
            <Form.Item name="code" label="Code">
              <Input />
            </Form.Item>
          </Col>
          <Col xs={24} md={12}>
            <Form.Item name="fabric" label="Fabric">
              <Input />
            </Form.Item>
          </Col>
          <Col xs={24} md={12}>
            <Form.Item name="typeId" label="Type" rules={[{ required: true, message: "Pick a type (types are set up under Masters)" }]}>
              <MasterPicker options={types} />
            </Form.Item>
          </Col>
          <Col xs={24} md={12}>
            <Form.Item name="piecesPerDesign" label="Pieces per design">
              <InputNumber min={1} style={{ width: "100%" }} />
            </Form.Item>
          </Col>
          <Col xs={24} md={12}>
            <Form.Item label="Total pieces">
              <Input
                disabled
                value={perDesign ? `${designs.length} designs × ${Number(perDesign).toLocaleString("en-IN")} = ${(designs.length * perDesign).toLocaleString("en-IN")} pcs` : "—"}
              />
            </Form.Item>
          </Col>
        </Row>

        <Typography.Text strong>Design colours</Typography.Text>
        <Form.List name="designs">
          {(fields, { add, remove }) => (
            <div style={{ marginTop: 8 }}>
              <Row gutter={8}>
                {fields.map((f, i) => (
                  <Col xs={12} md={8} key={f.key}>
                    <Space.Compact block>
                      <Form.Item name={[f.name, "colourName"]} rules={[{ required: true, message: "Colour" }]} style={{ flex: 1 }}>
                        <Input placeholder={`Design ${i + 1}`} />
                      </Form.Item>
                      {fields.length > 1 && <Button icon={<DeleteOutlined />} onClick={() => remove(f.name)} />}
                    </Space.Compact>
                  </Col>
                ))}
              </Row>
              <Button type="dashed" icon={<PlusOutlined />} onClick={() => add({ colourName: "" })} style={{ marginBottom: 16 }}>
                Add design
              </Button>
            </div>
          )}
        </Form.List>

        <Typography.Text strong>Size ratio (per design)</Typography.Text>
        <Row gutter={8} style={{ marginTop: 8 }}>
          {SIZES.map((s) => (
            <Col span={6} key={s}>
              <Form.Item name={["sizes", s]} label={SIZE_LABEL[s]}>
                <InputNumber min={0} style={{ width: "100%" }} />
              </Form.Item>
            </Col>
          ))}
        </Row>
        {perDesign > 0 && (
          <Alert
            type={ratioSum === perDesign ? "success" : "warning"}
            showIcon
            title={`Sizes add up to ${ratioSum} of ${perDesign} pieces per design`}
            style={{ marginBottom: 16 }}
          />
        )}

        <Typography.Text strong>Fabric per piece</Typography.Text>
        <Typography.Paragraph type="secondary" style={{ margin: "2px 0 8px" }}>
          Meters one piece takes, used to estimate pieces when fabric is given on a job.
        </Typography.Paragraph>
        <Form.List name="perPiece">
          {(fields, { add, remove }) => (
            <div style={{ marginBottom: 16 }}>
              {fields.map((f) => {
                const mine = rows[f.name]?.partId;
                // Each part once: hide parts picked on other rows, and hidden parts unless already chosen.
                const options = allParts
                  .filter((p) => p.id === mine || (p.isActive && !rows.some((r) => r?.partId === p.id)))
                  .map((p) => ({ value: p.id, label: p.name }));
                return (
                  <div key={f.key} style={{ display: "flex", gap: 8, alignItems: "flex-start" }}>
                    <Form.Item name={[f.name, "partId"]} style={{ flex: 3, marginBottom: 8 }} rules={[{ required: !!rows[f.name]?.meters, message: "Pick a part" }]}>
                      <Select
                        showSearch
                        optionFilterProp="label"
                        placeholder="Part (T-shirt, Kurta…)"
                        options={options}
                        popupRender={(menu) => (
                          <>
                            {menu}
                            <Divider style={{ margin: "4px 0" }} />
                            <Button type="text" block icon={<PlusOutlined />} style={{ textAlign: "left" }} onClick={() => setAdding(f.name)}>
                              Add new part
                            </Button>
                          </>
                        )}
                      />
                    </Form.Item>
                    <Form.Item name={[f.name, "meters"]} style={{ flex: 2, marginBottom: 8 }}>
                      <InputNumber min={0.01} max={999} step={0.25} precision={2} suffix="m" style={{ width: "100%" }} inputMode="decimal" placeholder="e.g. 2" />
                    </Form.Item>
                    <Button aria-label="Remove" icon={<DeleteOutlined />} onClick={() => remove(f.name)} />
                  </div>
                );
              })}
              <Button type="dashed" icon={<PlusOutlined />} onClick={() => add({})}>
                Add part
              </Button>
            </div>
          )}
        </Form.List>

        <Form.Item name="photos" label="Catalogue photos" extra="The first photo is the thumbnail. Design photos added on a job show here too.">
          <PhotosInput />
        </Form.Item>
      </Form>

      <Modal
        title="Add new part"
        open={adding !== null}
        okText="Add"
        confirmLoading={addingBusy}
        okButtonProps={{ disabled: !newPart.trim() }}
        onOk={saveNewPart}
        onCancel={() => {
          setAdding(null);
          setNewPart("");
        }}
        destroyOnHidden
      >
        <Input autoFocus placeholder="e.g. Kurti" maxLength={40} value={newPart} onChange={(e) => setNewPart(e.target.value)} onPressEnter={() => newPart.trim() && saveNewPart()} />
        <Typography.Paragraph type="secondary" style={{ margin: "8px 0 0" }}>
          It is added to the Parts list under Masters, so it can be picked on jobs too.
        </Typography.Paragraph>
      </Modal>
    </Drawer>
  );
}
