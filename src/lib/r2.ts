import "server-only";
import { AwsClient } from "aws4fetch";

// Photos live in a private Cloudflare R2 bucket. The app stores "/photos/<key>"; that route checks
// the login and redirects to a link that works for an hour, so the photo itself loads from R2.

export const PHOTO_PREFIX = "job-challan/";
/** Keys the app writes: job-challan/<uuid>.jpg. Anything else is refused. */
export const isPhotoKey = (key: string) => /^job-challan\/[0-9a-f-]{36}\.jpg$/.test(key);

function bucket() {
  const { R2_ACCOUNT_ID: account, R2_ACCESS_KEY_ID: accessKeyId, R2_SECRET_ACCESS_KEY: secretAccessKey, R2_BUCKET: name } = process.env;
  if (!account || !accessKeyId || !secretAccessKey || !name) return null;
  return {
    client: new AwsClient({ accessKeyId, secretAccessKey, service: "s3", region: "auto" }),
    url: (key: string) => `https://${account}.r2.cloudflarestorage.com/${name}/${key}`,
  };
}

/** Saves a JPEG. Throws if R2 is not set up ("not configured") or refuses it. */
export async function putPhoto(key: string, body: ArrayBuffer) {
  const b = bucket();
  if (!b) throw new Error("not configured");
  // Sign, then send the plain bytes: a signed Request carries a stream body, which goes out without
  // the Content-Length R2 insists on (411).
  // A key is never reused, so the file never changes: browsers may keep it without asking R2 again.
  const headers = { "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=31536000, immutable" };
  const signed = await b.client.sign(b.url(key), { method: "PUT", body, headers });
  // R2 now and then answers 503 ServiceUnavailable (about 1 in 25 here) or drops the connection; Cloudflare's
  // advice is to retry. Same key every time, so a retry can't leave a duplicate.
  let last = "";
  for (const wait of [0, 300, 1000, 2500]) {
    if (wait) await new Promise((r) => setTimeout(r, wait));
    const res = await fetch(signed.url, { method: "PUT", headers: signed.headers, body }).catch((e: Error) => {
      last = `${e.message} ${String((e.cause as Error | undefined)?.message ?? "")}`;
      return null;
    });
    if (res?.ok) return;
    if (res) {
      last = `${res.status} ${await res.text().catch(() => "")}`;
      if (res.status < 500) break; // 4xx: retrying won't help
    }
  }
  throw new Error(`R2 upload failed: ${last}`);
}

/** A link to the photo that works for `seconds`, or null if R2 is not set up. */
export async function signedPhotoUrl(key: string, seconds = 3600) {
  const b = bucket();
  if (!b) return null;
  const signed = await b.client.sign(`${b.url(key)}?X-Amz-Expires=${seconds}`, { aws: { signQuery: true } });
  return signed.url;
}

/** The photo's bytes, or null if R2 is not set up or can't give it within 8 seconds. */
export async function getPhoto(key: string): Promise<Uint8Array | null> {
  const b = bucket();
  if (!b) return null;
  try {
    const res = await b.client.fetch(b.url(key), { signal: AbortSignal.timeout(8000) });
    return res.ok ? new Uint8Array(await res.arrayBuffer()) : null;
  } catch {
    return null;
  }
}
