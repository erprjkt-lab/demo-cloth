import { getUser } from "@/lib/auth";
import { isPhotoKey, signedPhotoUrl } from "@/lib/r2";

/**
 * /photos/<key>: the stored address of every photo. Logged-in users are sent on to a one-hour R2
 * link (the browser keeps that redirect for 50 minutes, so a page of photos costs few calls here).
 */
export async function GET(_req: Request, { params }: { params: Promise<{ key: string[] }> }) {
  if (!(await getUser())) return new Response("Log in to see photos", { status: 401 });
  const key = (await params).key.join("/");
  if (!isPhotoKey(key)) return new Response("Not found", { status: 404 });
  const url = await signedPhotoUrl(key);
  if (!url) return new Response("Photo storage is not set up", { status: 503 });
  return new Response(null, { status: 302, headers: { Location: url, "Cache-Control": "private, max-age=3000" } });
}
