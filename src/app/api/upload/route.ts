import { randomUUID } from "node:crypto";
import { getUser } from "@/lib/auth";
import { can } from "@/lib/permissions";
import { PHOTO_PREFIX, putPhoto } from "@/lib/r2";

// The browser shrinks the photo to a ~1280 px JPEG first (lib/photo.ts), so it is well under this.
const MAX_BYTES = 4 * 1024 * 1024;

/** Saves one photo (the request body, a JPEG) to R2. Returns { url, publicId } to store. */
export async function POST(req: Request) {
  const me = await getUser();
  // Anyone who can add catalogues or jobs may upload photos.
  if (!me || !(can(me.perms, "catalogs", "write") || can(me.perms, "catalogs", "modify") || can(me.perms, "jobs", "write"))) {
    return new Response("You can't upload photos", { status: 403 });
  }
  const body = await req.arrayBuffer();
  if (body.byteLength > MAX_BYTES) return new Response("Photo is too large", { status: 413 });
  const b = new Uint8Array(body);
  if (!(b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff)) return new Response("That file isn't a photo", { status: 400 });

  const key = `${PHOTO_PREFIX}${randomUUID()}.jpg`;
  try {
    await putPhoto(key, body);
  } catch (e) {
    if ((e as Error).message === "not configured") return new Response("Photo upload is not set up yet", { status: 503 });
    console.error(e);
    return new Response("Upload failed. Try again.", { status: 502 });
  }
  return Response.json({ url: `/photos/${key}`, publicId: key });
}
