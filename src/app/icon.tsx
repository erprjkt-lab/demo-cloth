import { ImageResponse } from "next/og";
import { MARK_JPG } from "@/lib/brand-images";

export function generateImageMetadata() {
  return [192, 512].map((s) => ({ id: String(s), size: { width: s, height: s }, contentType: "image/png" }));
}

export default async function Icon({ id }: { id: string | Promise<string> }) {
  const s = Number(await id);
  return new ImageResponse(<Mark size={s} />, { width: s, height: s });
}

// The peacock feather on white, inside the middle ~70%, so it also works as a maskable icon.
export function Mark({ size }: { size: number }) {
  return (
    <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "#FFFFFF" }}>
      {/* eslint-disable-next-line @next/next/no-img-element -- ImageResponse draws plain <img> only */}
      <img src={`data:image/jpeg;base64,${MARK_JPG}`} width={size * 0.8} height={size * 0.8} alt="" />
    </div>
  );
}
