// dhamma-chant-hub Worker
//   /api/*    → static JSON (สร้างจาก content/) + CORS ให้แอปอื่นดึงได้
//   /audio/*  → ไฟล์เสียงจาก R2 (binding: AUDIO) รองรับ Range สำหรับ seek
//   อื่น ๆ     → หน้าเว็บ PWA ใน public/

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, HEAD, OPTIONS",
  "access-control-allow-headers": "*",
  "access-control-expose-headers": "content-length, content-range, accept-ranges, etag",
};

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", ...CORS },
  });

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const isApi = url.pathname.startsWith("/api/");
    const isAudio = url.pathname.startsWith("/audio/");

    if (isApi || isAudio) {
      if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
      if (request.method !== "GET" && request.method !== "HEAD") return json({ error: "method_not_allowed" }, 405);
    }
    if (isAudio) return serveAudio(request, env, url);
    if (isApi) {
      const res = await env.ASSETS.fetch(request);
      if (res.status === 404) return json({ error: "not_found" }, 404);
      const out = new Response(res.body, res);
      for (const [k, v] of Object.entries(CORS)) out.headers.set(k, v);
      out.headers.set("cache-control", "public, max-age=300");
      return out;
    }
    return env.ASSETS.fetch(request);
  },
};

async function serveAudio(request, env, url) {
  if (!env.AUDIO) return json({ error: "audio_storage_not_configured" }, 503);
  let key;
  try {
    key = decodeURIComponent(url.pathname.slice("/audio/".length));
  } catch {
    return json({ error: "bad_path" }, 400);
  }
  if (!key) return json({ error: "not_found" }, 404);

  const headers = new Headers(CORS);
  headers.set("accept-ranges", "bytes");
  headers.set("cache-control", "public, max-age=31536000, immutable");

  if (request.method === "HEAD") {
    const head = await env.AUDIO.head(key);
    if (!head) return json({ error: "not_found" }, 404);
    head.writeHttpMetadata(headers);
    headers.set("etag", head.httpEtag);
    headers.set("content-length", String(head.size));
    return new Response(null, { headers });
  }

  const hasRange = request.headers.has("range");
  let obj;
  try {
    obj = await env.AUDIO.get(key, { range: request.headers, onlyIf: request.headers });
  } catch {
    return json({ error: "range_not_satisfiable" }, 416);
  }
  if (!obj) return json({ error: "not_found" }, 404);
  obj.writeHttpMetadata(headers);
  headers.set("etag", obj.httpEtag);
  if (!("body" in obj)) return new Response(null, { status: 304, headers });

  if (hasRange && obj.range && typeof obj.range.offset === "number") {
    const start = obj.range.offset;
    const length = obj.range.length ?? obj.size - start;
    headers.set("content-range", `bytes ${start}-${start + length - 1}/${obj.size}`);
    headers.set("content-length", String(length));
    return new Response(obj.body, { status: 206, headers });
  }
  headers.set("content-length", String(obj.size));
  return new Response(obj.body, { headers });
}
