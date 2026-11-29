// Browser-only. The one place that knows the photo provider: swap Cloudinary here.
// Phone photos are often 5–20 MB (and HEIC on iPhones); they are re-encoded here to a small JPEG,
// so the limit only guards against something that isn't a photo at all.
const MAX_BYTES = 40 * 1024 * 1024;

export async function uploadPhoto(file: File): Promise<{ url: string; publicId: string }> {
  // Some phone galleries hand over a blank type; the decode below is the real check.
  if (file.type && !file.type.startsWith("image/")) throw new Error("That file isn't a photo");
  if (file.size > MAX_BYTES) throw new Error("Photo is too large (over 40 MB)");
  const jpeg = await compress(file);

  const sign = await fetch("/api/upload-sign", { method: "POST" });
  if (!sign.ok) throw new Error(sign.status === 503 ? "Photo upload is not set up yet" : sign.status === 403 ? "You can't upload photos" : "Could not start upload");
  const { cloudName, apiKey, timestamp, folder, signature } = await sign.json();

  const body = new FormData();
  body.append("file", jpeg, "photo.jpg");
  body.append("api_key", apiKey);
  body.append("timestamp", String(timestamp));
  body.append("folder", folder);
  body.append("signature", signature);
  const res = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/image/upload`, { method: "POST", body }).catch(() => null);
  if (!res) throw new Error("Upload failed. Check your internet connection and try again.");
  if (!res.ok) throw new Error("Upload failed. Try again.");
  const json = await res.json();
  return { url: json.secure_url, publicId: json.public_id };
}

/** Longest side 1280 px, JPEG quality 0.7, turned the right way up (EXIF orientation applied). */
async function compress(file: File): Promise<Blob> {
  let img: ImageBitmap;
  try {
    img = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new Error("Could not read this photo. Use a JPG or PNG, or take it again with the camera.");
  }
  const scale = Math.min(1, 1280 / Math.max(img.width, img.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(img.width * scale);
  canvas.height = Math.round(img.height * scale);
  canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
  img.close();
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Could not read this photo"))), "image/jpeg", 0.7),
  );
}
