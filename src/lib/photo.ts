// Browser-only. Shrinks a photo and uploads it (the server side is app/api/upload and lib/r2.ts).
// Phone photos are often 5–20 MB (and HEIC on iPhones); they are re-encoded here to a small JPEG,
// so the limit only guards against something that isn't a photo at all.
const MAX_BYTES = 40 * 1024 * 1024;

export async function uploadPhoto(file: File): Promise<{ url: string; publicId: string }> {
  // Some phone galleries hand over a blank type; the decode below is the real check.
  if (file.type && !file.type.startsWith("image/")) throw new Error("That file isn't a photo");
  if (file.size > MAX_BYTES) throw new Error("Photo is too large (over 40 MB)");
  const jpeg = await compress(file);

  // Saved through the app to a private R2 bucket (see lib/r2.ts); the reply is the address to store.
  const res = await fetch("/api/upload", { method: "POST", headers: { "Content-Type": "image/jpeg" }, body: jpeg }).catch(() => null);
  if (!res) throw new Error("Upload failed. Check your internet connection and try again.");
  if (!res.ok) throw new Error((await res.text().catch(() => "")) || "Upload failed. Try again.");
  return res.json();
}

/**
 * Longest side 1280 px, JPEG quality 0.7, turned the right way up.
 * Decoded with an <img>: it reads whatever the phone's browser can show (HEIC on iPhones) and applies
 * the photo's rotation tag (iPhones save many portrait shots sideways plus a tag), and drawing it keeps
 * that rotation. createImageBitmap ignored the tag on older iPhone Safari.
 */
async function compress(file: File): Promise<Blob> {
  const src = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = src;
    try {
      await img.decode();
    } catch {
      throw new Error("Could not read this photo. Use a JPG or PNG, or take it again with the camera.");
    }
    const scale = Math.min(1, 1280 / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);
    canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
    return await new Promise((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Could not read this photo"))), "image/jpeg", 0.7),
    );
  } finally {
    URL.revokeObjectURL(src);
  }
}
