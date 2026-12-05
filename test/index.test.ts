import { env } from "cloudflare:workers";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { app } from "../src/index.ts";

const auth = { Authorization: "Bearer admin-token" };

beforeEach(async () => {
  await env.DB.batch([
    env.DB.prepare("DELETE FROM posts"),
    env.DB.prepare("DELETE FROM state"),
  ]);
});

afterEach(() => {
  vi.restoreAllMocks();
});

test("unknown paths return 404", async () => {
  const res = await app.request("/unknown", {}, env);
  expect(res.status).toBe(404);
});

test("the API requires the admin token", async () => {
  const none = await app.request("/api/status", {}, env);
  const wrong = await app.request(
    "/api/status",
    { headers: { Authorization: "Bearer nope" } },
    env,
  );
  expect(none.status).toBe(401);
  expect(wrong.status).toBe(401);
});

test("status reports the last ID and forwarded posts", async () => {
  await env.DB.batch([
    env.DB.prepare("INSERT INTO state (key, value) VALUES ('last_id', '20')"),
    env.DB.prepare(
      "INSERT INTO posts (x_id, bsky_uri, bsky_cid) VALUES ('20', 'at://p/20', 'c')",
    ),
  ]);
  const res = await app.request("/api/status", { headers: auth }, env);
  const body = await res.json<{
    lastId: string;
    forwarded: number;
    latest: { x_id: string }[];
  }>();
  expect(body.lastId).toBe("20");
  expect(body.forwarded).toBe(1);
  expect(body.latest.map((p) => p.x_id)).toEqual(["20"]);
});

test("run forwards immediately", async () => {
  vi.spyOn(globalThis, "fetch").mockResolvedValue(
    Response.json({
      next_cursor: null,
      tweets: [
        {
          id_str: "30",
          full_text: "",
          in_reply_to_status_id_str: null,
          is_quote_status: false,
          retweeted_status: null,
          user: { id_str: "1", screen_name: "me" },
        },
      ],
    }),
  );
  const res = await app.request(
    "/api/run",
    { method: "POST", headers: auth },
    env,
  );
  expect(res.status).toBe(200);
  expect(
    await env.DB.prepare("SELECT value FROM state WHERE key = 'last_id'").first(
      "value",
    ),
  ).toBe("30");
});
