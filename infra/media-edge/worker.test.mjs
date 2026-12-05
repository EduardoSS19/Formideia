import test from "node:test";
import assert from "node:assert/strict";
import {serve} from "./worker.mjs";

const digest = "a".repeat(64);
const path = "/media/v1/accounts/2/sites/7/" + "b".repeat(32) + "/320x200-" + digest + ".webp";
const host = "media.example.test";
const request = (p = path, options = {}) => new Request("https://" + host + p, options);

function fixture() {
  const events = [], operations = [], pending = [], entries = new Map();
  const data = new Uint8Array([1, 2, 3, 4]);
  const meta = {visibility: "published", account_id: "2", site_id: "7", sha256: digest};
  const publication = {visibility: "published", account_id: "2", site_id: "7",
    variants: path.split("/").at(-1)};
  const obj = () => ({size: data.length, customMetadata: {...meta},
    body: new Response(data).body});
  let published = true;
  const env = {MEDIA_DELIVERY_ENABLED: "true", MEDIA_HOST: host,
    MEDIA_ANALYTICS: {writeDataPoint: event => events.push(event)},
    PUBLIC_MEDIA: {
      get: async key => { operations.push(["get", key]); return obj(); },
      head: async key => {
        operations.push(["head", key]);
        if (key.endsWith("/_published")) {
          return published ? {size: 0, customMetadata: publication} : null;
        }
        return {size: data.length, customMetadata: {...meta}};
      },
    }};
  const cache = {match: async key => entries.get(key.url)?.clone(),
    put: async (key, value) => { entries.set(key.url, value); }};
  const ctx = {waitUntil: promise => pending.push(promise)};
  return {env, cache, ctx, events, operations, meta, pending,
    setPublished: value => { published = value; },
    fetch: (req = request()) => serve(req, env, ctx, cache)};
}

test("GET miss and cache hit verify publication and count R2 reads", async () => {
  const f = fixture();
  for (let n = 0; n < 2; n++) {
    const response = await f.fetch();
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("Content-Type"), "image/webp");
    assert.equal(response.headers.get("Cache-Control"), "no-store");
    assert.equal(response.headers.get("Set-Cookie"), null);
    assert.deepEqual([...new Uint8Array(await response.arrayBuffer())], [1,2,3,4]);
    await Promise.all(f.pending);
  }
  assert.deepEqual(f.operations.map(([operation]) => operation), ["head", "get", "head"]);
  assert.deepEqual(f.events.map(x => x.doubles), [[4,1,0,2],[4,1,1,1]]);
  assert.deepEqual(f.events[0].blobs, ["2","7","public","offered_v1"]);
  assert.deepEqual(f.events[0].indexes, ["7"]);
});

test("HEAD is zero bytes and range/conditional headers cannot poison cache", async () => {
  const f = fixture();
  const head = await f.fetch(request(path, {method: "HEAD"}));
  assert.equal(head.status, 200);
  assert.equal((await head.arrayBuffer()).byteLength, 0);
  assert.equal(f.operations[0][0], "head");
  const res = await f.fetch(request(path, {headers: {Range: "bytes=0-1", "If-None-Match": '"x"'}}));
  assert.equal(res.status, 200);
  assert.equal((await res.arrayBuffer()).byteLength, 4);
  assert.deepEqual(f.events.map(x => x.doubles), [[0,1,0,2],[4,1,0,2]]);
});

test("a missing publication marker blocks both origin reads and cached copies", async () => {
  const f = fixture();
  f.setPublished(false);
  assert.equal((await f.fetch()).status, 404);
  assert.equal(f.operations.length, 1);
  f.setPublished(true);
  assert.equal((await f.fetch()).status, 200);
  await Promise.all(f.pending);
  f.setPublished(false);
  assert.equal((await f.fetch()).status, 404);
  assert.equal(f.events.length, 1);
});

test("a published bundle only serves variants listed by the writer", async () => {
  const f = fixture();
  assert.equal((await f.fetch(request(path.replace("320x200", "640x400")))).status, 404);
  assert.equal(f.operations.length, 1);
  assert.equal(f.events.length, 0);
});

test("disabled, wrong host, private paths, invalid keys and query are blocked before storage", async () => {
  const f = fixture();
  for (const req of [
    request("/sites/7/bundles/" + "b".repeat(32) + "/original/" + digest + ".jpg"),
    request(path + "?site=8"),
    request(path.replace("320x200", "9999x200")),
    request(path.replace(".webp", ".svg")),
    request(path.replace("/sites/7/", "/sites/%37/")),
    new Request("https://wrong.example.test" + path),
    request(path, {method: "POST"}),
  ]) assert.ok((await f.fetch(req)).status >= 400);
  f.env.MEDIA_DELIVERY_ENABLED = "false";
  assert.equal((await f.fetch()).status, 503);
  assert.equal(f.operations.length, 0);
  assert.equal(f.events.length, 0);
});

test("unpublished or mismatched metadata and absent object never served", async () => {
  for (const changes of [{visibility:"draft"},{account_id:"3"},{site_id:"8"},{sha256:"bad"}]) {
    const f = fixture();
    Object.assign(f.meta, changes);
    assert.equal((await f.fetch()).status, 404);
    assert.equal(f.events.length, 0);
  }
  const f = fixture();
  f.env.PUBLIC_MEDIA.get = async () => null;
  assert.equal((await f.fetch()).status, 404);
});

test("telemetry or cache outage does not break a valid public image", async () => {
  const f = fixture();
  f.env.MEDIA_ANALYTICS.writeDataPoint = () => {throw new Error("failed");};
  f.cache.match = async () => {throw new Error("failed");};
  f.cache.put = async () => {throw new Error("failed");};
  const res = await f.fetch();
  assert.equal(res.status, 200);
  assert.equal((await res.arrayBuffer()).byteLength, 4);
  await Promise.all(f.pending);
});
