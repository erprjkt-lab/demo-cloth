"use client";

import { useEffect, useRef, useState } from "react";
import { CameraOutlined, CloseOutlined, DeleteOutlined, PictureOutlined, PlusOutlined, SwapOutlined, UploadOutlined } from "@ant-design/icons";
import { Alert, Button, Image, Space } from "antd";
import { uploadPhoto } from "@/lib/photo";

export type Photo = { url: string; publicId: string } | null;
/** A catalogue photo; caption (the design's name) is for display only. */
export type ListPhoto = { url: string; publicId: string; designId?: string | null; caption?: string };

/**
 * Uploads picked files one by one. Phones and tablets get "Take photo" (opens the camera) and
 * "Choose from gallery"; computers get one upload button.
 */
function usePicker(onPhoto: (p: { url: string; publicId: string }) => void, multiple = false, onBusy?: (busy: boolean) => void) {
  const [busy, setBusyState] = useState(false);
  const setBusy = (b: boolean) => {
    setBusyState(b);
    onBusy?.(b);
  };
  const [error, setError] = useState("");
  // Touch screens get the camera button. Known only in the browser, so it starts false (matches the server render).
  const [touch, setTouch] = useState(false);
  useEffect(() => setTouch(window.matchMedia("(pointer: coarse)").matches), []);
  const gallery = useRef<HTMLInputElement>(null);
  const camera = useRef<HTMLInputElement>(null);

  async function pick(e: React.ChangeEvent<HTMLInputElement>) {
    const files = [...(e.target.files ?? [])];
    e.target.value = ""; // the same photo can be picked again after an error
    if (!files.length) return;
    setBusy(true);
    setError("");
    // Each photo on its own: one bad file doesn't stop the others.
    let failed = 0;
    let reason = "";
    for (const file of files) {
      try {
        onPhoto(await uploadPhoto(file));
      } catch (err) {
        failed++;
        reason = (err as Error).message;
      }
    }
    if (failed) setError(files.length > 1 ? `${failed} of ${files.length} photos were not added: ${reason}` : reason);
    setBusy(false);
  }

  const inputs = (
    <>
      {/* accept="image/*" lets phones offer every photo they have (HEIC included); capture opens the back camera. */}
      <input ref={gallery} type="file" accept="image/*" multiple={multiple} hidden onChange={pick} />
      <input ref={camera} type="file" accept="image/*" capture="environment" hidden onChange={pick} />
    </>
  );
  const buttons = (label: string) =>
    busy ? (
      <Button loading>Uploading…</Button>
    ) : touch ? (
      <Space wrap>
        <Button icon={<CameraOutlined />} onClick={() => camera.current?.click()}>
          Take photo
        </Button>
        <Button icon={<PictureOutlined />} onClick={() => gallery.current?.click()}>
          Choose from gallery
        </Button>
      </Space>
    ) : (
      <Button icon={label.startsWith("Add") ? <PlusOutlined /> : <UploadOutlined />} onClick={() => gallery.current?.click()}>
        {label}
      </Button>
    );
  const errorBox = error && <Alert type="error" showIcon title={error} style={{ marginTop: 8 }} />;
  return { busy, gallery, inputs, buttons, errorBox };
}

/** One photo. Works standalone or as an antd Form.Item child (value / onChange). onBusy: an upload started / finished. */
export function PhotoInput({ value = null, onChange, onBusy }: { value?: Photo; onChange?: (p: Photo) => void; onBusy?: (busy: boolean) => void }) {
  const { busy, gallery, inputs, buttons, errorBox } = usePicker((p) => onChange?.(p), false, onBusy);
  return (
    <div>
      {inputs}
      {value ? (
        <Space align="start" wrap>
          <Image src={value.url} width={96} height={96} style={{ objectFit: "cover", borderRadius: 8 }} alt="" />
          <Space orientation="vertical" size={8}>
            <Button icon={<SwapOutlined />} loading={busy} onClick={() => gallery.current?.click()}>
              {busy ? "Uploading…" : "Change"}
            </Button>
            <Button icon={<DeleteOutlined />} disabled={busy} onClick={() => onChange?.(null)}>
              Remove
            </Button>
          </Space>
        </Space>
      ) : (
        buttons("Upload photo")
      )}
      {errorBox}
    </div>
  );
}

/** Several photos (gallery picks can be multiple). The first one is the thumbnail. Form.Item child. onBusy: uploads started / finished. */
export function PhotosInput({ value = [], onChange, onBusy }: { value?: ListPhoto[]; onChange?: (p: ListPhoto[]) => void; onBusy?: (busy: boolean) => void }) {
  // Uploads finish one at a time; keep the latest list so none is lost.
  const latest = useRef(value);
  latest.current = value;
  const set = (p: ListPhoto[]) => {
    latest.current = p;
    onChange?.(p);
  };
  const { inputs, buttons, errorBox } = usePicker((p) => set([...latest.current, p]), true, onBusy);
  return (
    <div>
      {inputs}
      {value.length > 0 && (
        <Image.PreviewGroup>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 8 }}>
            {value.map((p, i) => (
              <div key={p.url} style={{ position: "relative", width: 96 }}>
                <Image src={p.url} width={96} height={96} style={{ objectFit: "cover", borderRadius: 8 }} alt={p.caption ?? ""} />
                <Button
                  size="small"
                  shape="circle"
                  aria-label="Remove photo"
                  icon={<CloseOutlined />}
                  style={{ position: "absolute", top: 4, right: 4 }}
                  onClick={() => set(value.filter((_, j) => j !== i))}
                />
                {p.caption && (
                  <div style={{ fontSize: 12, color: "#475569", textAlign: "center", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.caption}</div>
                )}
              </div>
            ))}
          </div>
        </Image.PreviewGroup>
      )}
      {buttons("Add photos")}
      {errorBox}
    </div>
  );
}
