// Supabase Edge Function: message-photo
// Hands the signed-in owner the photo bytes themselves, and deletes photos when
// a message is deleted.
//
// Why bytes and not a link: a signed URL dies after a few minutes, so any
// thumbnail rendered from an older render stops working. The owner's browser
// asks for the bytes, keeps them in memory as a blob URL, and nothing expires.
//
// The message-photos bucket is private and has no read policy for anyone: not
// anon, not authenticated. The only way to an image is this function, and it
// answers one person - the owner's own login. The service role key never leaves
// the server, and the bytes never become a shareable public link.

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const OWNER_EMAIL = (Deno.env.get("ADMIN_EMAIL") ?? "3moryashraf90@gmail.com").toLowerCase();
const BUCKET = "message-photos";
const MAX_BYTES = 16 * 1024 * 1024;

const ALLOWED_ORIGINS = ["https://7lbsaa1.github.io", "https://7lbsaa.vercel.app"];

function corsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get("origin") ?? "";
  const allow = ALLOWED_ORIGINS.includes(origin) ? origin : "null";
  return {
    "access-control-allow-origin": allow,
    "access-control-allow-methods": "POST, OPTIONS",
    "access-control-allow-headers": "authorization, content-type, apikey, x-client-info",
    "access-control-max-age": "86400",
    vary: "Origin",
  };
}

const json = (body: unknown, status = 200, req?: Request) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json",
      "cache-control": "no-store",
      ...(req ? corsHeaders(req) : {}),
    },
  });

// A message photo is always "msg/<uuid>.jpg". Anything else is refused, so the
// caller cannot walk the bucket or reach another object.
const NAME_RE = /^msg\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|jpeg|png|webp|gif|heic|heif|avif|bmp|tif|tiff)$/;

async function ownerFrom(req: Request): Promise<boolean> {
  const header = req.headers.get("authorization") ?? "";
  const match = header.match(/^Bearer\s+(.+)$/i);
  if (!match) return false;
  const res = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
    headers: { Authorization: `Bearer ${match[1]}`, apikey: ANON_KEY },
  });
  if (!res.ok) return false;
  const user = await res.json().catch(() => null);
  return String(user?.email ?? "").toLowerCase() === OWNER_EMAIL;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return json({ ok: true }, 200, req);
  if (req.method !== "POST") return json({ ok: false, error: "method" }, 405, req);
  if (!SUPABASE_URL || !SERVICE_KEY || !ANON_KEY) {
    return json({ ok: false, error: "not configured" }, 500, req);
  }
  if (!(await ownerFrom(req))) return json({ ok: false, error: "forbidden" }, 403, req);

  let body: { path?: unknown; paths?: unknown; action?: unknown };
  try {
    body = await req.json();
  } catch {
    return json({ ok: false, error: "bad json" }, 400, req);
  }

  const raw = Array.isArray(body?.paths) ? body.paths : body?.path ? [body.path] : [];
  const paths = [...new Set(raw.filter((p): p is string => typeof p === "string" && NAME_RE.test(p)))];
  if (!paths.length) return json({ ok: false, error: "no valid path" }, 400, req);

  const auth = { Authorization: `Bearer ${SERVICE_KEY}`, apikey: SERVICE_KEY };

  if (body?.action === "delete") {
    const res = await fetch(`${SUPABASE_URL}/storage/v1/object/${BUCKET}`, {
      method: "DELETE",
      headers: { ...auth, "Content-Type": "application/json" },
      body: JSON.stringify({ prefixes: paths }),
    });
    return json({ ok: res.ok, deleted: res.ok ? paths : [] }, res.ok ? 200 : 502, req);
  }

  // One image per request: the response is the image itself, not a link to it.
  if (paths.length !== 1) return json({ ok: false, error: "one path per request" }, 400, req);
  const path = paths[0];

  const res = await fetch(`${SUPABASE_URL}/storage/v1/object/${BUCKET}/${path}`, { headers: auth });
  if (!res.ok) return json({ ok: false, error: "no such photo" }, 404, req);

  const bytes = new Uint8Array(await res.arrayBuffer());
  if (bytes.byteLength > MAX_BYTES) return json({ ok: false, error: "too large" }, 413, req);

  const stored = (res.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
  const BY_EXT: Record<string, string> = {
    jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp",
    gif: "image/gif", heic: "image/heic", heif: "image/heif", avif: "image/avif",
    bmp: "image/bmp", tif: "image/tiff", tiff: "image/tiff",
  };
  const ext = (path.split(".").pop() ?? "").toLowerCase();
  const mime = stored.startsWith("image/") ? stored : (BY_EXT[ext] ?? "application/octet-stream");

  return new Response(bytes, {
    status: 200,
    headers: {
      "content-type": mime,
      "content-length": String(bytes.byteLength),
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
      ...corsHeaders(req),
    },
  });
});
