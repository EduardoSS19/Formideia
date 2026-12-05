// Public media only. Bind a dedicated bucket containing explicitly published
// renditions, NEVER the private originals/drafts bucket.
const PATH = /^\/media\/v1\/accounts\/([1-9][0-9]{0,14})\/sites\/([1-9][0-9]{0,14})\/([a-f0-9]{32})\/([1-9][0-9]{0,3})x([1-9][0-9]{0,3})-([a-f0-9]{64})\.(webp|jpg|png)$/;
const TYPES = {webp: "image/webp", jpg: "image/jpeg", png: "image/png"};
const MAX_SIZE = 15 * 1024 * 1024;
const CACHE_SECONDS = 60;
const deny = (status = 404) => new Response(null, {
  status, headers: {"Cache-Control": "no-store", "X-Content-Type-Options": "nosniff"},
});

function metadataMatches(object, ids) {
  const meta = object.customMetadata || {};
  return meta.visibility === "published" && meta.account_id === ids.account &&
    meta.site_id === ids.site && meta.sha256 === ids.digest &&
    Number.isSafeInteger(object.size) && object.size > 0 && object.size <= MAX_SIZE;
}

function objectHeaders(size, extension) {
  // Do not forward arbitrary R2 HTTP metadata, cookies, or content disposition.
  return new Headers({
    "Content-Type": TYPES[extension],
    "Content-Length": String(size),
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Cross-Origin-Resource-Policy": "cross-origin",
  });
}

function track(env, ids, bytes, hit, reads) {
  // Offered payload length, NOT proof the client received all bytes.
  // WAE can sample events; aggregate with _sample_interval and mark estimated.
  try {
    env.MEDIA_ANALYTICS.writeDataPoint({
      indexes: [ids.site],
      blobs: [ids.account, ids.site, "public", "offered_v1"],
      doubles: [bytes, 1, hit ? 1 : 0, reads],
    });
  } catch {
    console.warn("Media analytics write failed");
  }
}

export async function serve(request, env, ctx, cache = globalThis.caches?.default) {
  if (env.MEDIA_DELIVERY_ENABLED !== "true" || !env.PUBLIC_MEDIA || !env.MEDIA_ANALYTICS ||
      !env.MEDIA_HOST || !cache) return deny(503);
  const url = new URL(request.url);
  if (url.protocol !== "https:" || url.host !== env.MEDIA_HOST || url.search || url.hash) return deny();
  if (request.method !== "GET" && request.method !== "HEAD") return deny(405);
  const match = PATH.exec(url.pathname);
  if (!match) return deny();
  const [, account, site, bundle, width, height, digest, extension] = match;
  if (Number(width) > 2560 || Number(height) > 2560) return deny();
  const ids = {account, site, digest};
  const key = url.pathname.slice("/media/v1/".length);
  // Consult R2 before using any cached bytes so revoked bundles stay unavailable
  // even if a request that began before revocation later fills a cache.
  let marker;
  try {
    marker = await env.PUBLIC_MEDIA.head(`accounts/${account}/sites/${site}/${bundle}/_published`);
  } catch {
    return deny(503);
  }
  const publication = marker?.customMetadata;
  if (marker?.size !== 0 || publication?.visibility !== "published" ||
      publication.account_id !== account || publication.site_id !== site ||
      typeof publication.variants !== "string" ||
      !publication.variants.split(",").includes(key.slice(key.lastIndexOf("/") + 1))) return deny();
  // Cache key is canonical, independent of cookies, query, Range, etc.
  // Never enable outer Workers Cache that bypasses this handler's telemetry.
  const cacheKey = new Request(url.origin + url.pathname, {method: "GET"});
  let hit;
  try { hit = await cache.match(cacheKey); } catch { hit = undefined; }
  if (hit && hit.status === 200) {
    const size = Number(hit.headers.get("Content-Length"));
    if (Number.isSafeInteger(size) && size > 0 && size <= MAX_SIZE &&
        hit.headers.get("Content-Type") === TYPES[extension]) {
      track(env, ids, request.method === "HEAD" ? 0 : size, true, 1);
      // Range and conditional headers are deliberately ignored; send a full
      // representation (or zero-byte HEAD), never claim a 206/304.
      return new Response(request.method === "HEAD" ? null : hit.body,
                          {status: 200, headers: objectHeaders(size, extension)});
    }
  }
  let object;
  try {
    object = request.method === "HEAD" ? await env.PUBLIC_MEDIA.head(key) : await env.PUBLIC_MEDIA.get(key);
  } catch {
    return deny(503);
  }
  if (!object || !metadataMatches(object, ids)) {
    if (object?.body) await object.body.cancel().catch(() => {});
    return deny();
  }
  if (request.method === "GET" && !object.body) return deny(503);
  const response = new Response(request.method === "HEAD" ? null : object.body,
      {status: 200, headers: objectHeaders(object.size, extension)});
  if (request.method === "GET") {
    const copy = response.clone();
    copy.headers.set("Cache-Control", "public, max-age=" + CACHE_SECONDS);
    ctx.waitUntil(cache.put(cacheKey, copy).catch(() => console.warn("Media cache write failed")));
  }
  track(env, ids, request.method === "HEAD" ? 0 : object.size, false, 2);
  return response;
}

export default {fetch(request, env, ctx) { return serve(request, env, ctx); }};
