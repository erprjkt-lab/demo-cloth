"use client";

import { useEffect, useRef, useState } from "react";
import { CameraOutlined, DeleteOutlined, PictureOutlined, SwapOutlined, UploadOutlined } from "@ant-design/icons";
import { Alert, Button, Image, Space } from "antd";
import { uploadPhoto } from "@/lib/photo";
import { thumb } from "@/lib/format";

export type Photo = { url: string; publicId: string } | null;

/**
 * Photo picker. Phones and tablets: "Take photo" (opens the camera) and "Choose from gallery".
 * Computers: "Upload photo". Works standalone or as an antd Form.Item child (value / onChange).
 */
export function PhotoInput({ value = null, onChange }: { value?: Photo; onChange?: (p: Photo) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // Touch screens get the camera button. Known only in the browser, so it starts false (matches the server render).
  const [touch, setTouch] = useState(false);
  useEffect(() => setTouch(window.matchMedia("(pointer: coarse)").matches), []);
  const gallery = useRef<HTMLInputElement>(null);
  const camera = useRef<HTMLInputElement>(null);

  async function pick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = ""; // the same photo can be picked again after an error
    if (!file) return;
    setBusy(true);
    setError("");
    try {
      onChange?.(await uploadPhoto(file));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      {/* accept="image/*" lets phones offer every photo they have (HEIC included); capture opens the back camera. */}
      <input ref={gallery} type="file" accept="image/*" hidden onChange={pick} />
      <input ref={camera} type="file" accept="image/*" capture="environment" hidden onChange={pick} />

      {value ? (
        <Space align="start" wrap>
          <Image src={thumb(value.url)} preview={{ src: value.url }} width={96} height={96} style={{ objectFit: "cover", borderRadius: 8 }} alt="" />
          <Space direction="vertical" size={8}>
            <Button icon={<SwapOutlined />} loading={busy} onClick={() => gallery.current?.click()}>
              {busy ? "Uploading…" : "Change"}
            </Button>
            <Button icon={<DeleteOutlined />} disabled={busy} onClick={() => onChange?.(null)}>
              Remove
            </Button>
          </Space>
        </Space>
      ) : busy ? (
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
        <Button icon={<UploadOutlined />} onClick={() => gallery.current?.click()}>
          Upload photo
        </Button>
      )}
      {error && <Alert type="error" showIcon title={error} style={{ marginTop: 8 }} />}
    </div>
  );
}
