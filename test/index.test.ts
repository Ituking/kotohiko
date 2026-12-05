import { env } from "cloudflare:workers";
import { beforeEach, expect, test } from "vitest";
import { app } from "../src/index.ts";

const ctx = (access?: object) =>
  ({
    waitUntil() {},
    passThroughOnException() {},
    props: {},
    access,
  }) as unknown as ExecutionContext;

beforeEach(async () => {
  await env.DB.batch([
    env.DB.prepare("DELETE FROM posts"),
    env.DB.prepare("DELETE FROM state"),
  ]);
});

test("unknown paths return 404", async () => {
  const res = await app.request("/unknown", {}, env, ctx());
  expect(res.status).toBe(404);
});

test("the API rejects requests that did not pass Cloudflare Access", async () => {
  const res = await app.request("/api/status", {}, env, ctx());
  expect(res.status).toBe(401);
});

test("status reports the last ID and forwarded posts", async () => {
  await env.DB.batch([
    env.DB.prepare("INSERT INTO state (key, value) VALUES ('last_id', '20')"),
    env.DB.prepare(
      "INSERT INTO posts (x_id, bsky_uri, bsky_cid) VALUES ('20', 'at://p/20', 'c')",
    ),
  ]);
  const res = await app.request(
    "/api/status",
    {},
    env,
    ctx({ aud: "aud", getIdentity: async () => undefined }),
  );
  const body = await res.json<{
    lastId: string;
    forwarded: number;
    latest: { x_id: string }[];
  }>();
  expect(body.lastId).toBe("20");
  expect(body.forwarded).toBe(1);
  expect(body.latest.map((p) => p.x_id)).toEqual(["20"]);
});

test("the manual run endpoint is gone", async () => {
  const res = await app.request(
    "/api/run",
    { method: "POST" },
    env,
    ctx({ aud: "aud", getIdentity: async () => undefined }),
  );
  expect(res.status).toBe(404);
});
