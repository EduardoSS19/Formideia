// Synthetic local benchmark only. Never deploy this endpoint.
const LIMIT = 10 * 1024 * 1024;
const EDGES = new Set([320, 1280, 2560, 0]);
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method !== "POST" || url.pathname !== "/benchmark" ||
        !env.BENCHMARK_TOKEN || request.headers.get("Authorization") !== "Bearer " + env.BENCHMARK_TOKEN)
      return new Response("Not found", {status: 404});
    const edge = Number(url.searchParams.get("edge"));
    const format = url.searchParams.get("format");
    const q = url.searchParams.get("quality");
    const quality = q === null ? undefined : Number(q);
    if (!url.searchParams.has("edge") || !EDGES.has(edge) ||
        !["image/webp", "image/png", "image/jpeg"].includes(format) ||
        (format === "image/png" ? q !== null : ![88,92,100].includes(quality)))
      return new Response("Invalid parameters", {status: 400});
    const length = Number(request.headers.get("Content-Length"));
    if (!Number.isSafeInteger(length) || length <= 0 || length > LIMIT || !request.body)
      return new Response("Invalid size", {status: 413});
    const bytes = await request.arrayBuffer();
    if (bytes.byteLength !== length || bytes.byteLength > LIMIT)
      return new Response("Invalid body", {status: 400});
    try {
      const started = Date.now();
      let input = env.IMAGES.input(new Response(bytes).body);
      if (edge) input = input.transform({width: edge, height: edge, fit: "scale-down"});
      const output = await input.output({format, ...(quality === undefined ? {} : {quality})});
      const response = output.response();
      if (!response.ok || response.headers.get("content-type")?.split(";")[0] !== format)
        return new Response("Transformation rejected", {status: 502});
      const content = await response.arrayBuffer();
      if (content.byteLength > 25 * 1024 * 1024)
        return new Response("Output too large", {status: 502});
      return new Response(content, {headers: {"Content-Type":format, "Cache-Control":"no-store",
        "X-Transform-Ms":String(Date.now() - started)}});
    } catch {
      return new Response("Transformation failed", {status: 502});
    }
  }
};
