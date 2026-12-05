import { env } from "cloudflare:workers";
import { Hono } from "hono";
import { bearerAuth } from "hono/bearer-auth";
import { forward } from "./forward.ts";

export const app = new Hono<{ Bindings: Env }>();

const encoder = new TextEncoder();

app.use(
  "/api/*",
  bearerAuth({
    verifyToken: (token) => {
      const given = encoder.encode(token);
      const expected = encoder.encode(env.ADMIN_TOKEN);
      return (
        Boolean(env.ADMIN_TOKEN) &&
        given.byteLength === expected.byteLength &&
        crypto.subtle.timingSafeEqual(given, expected)
      );
    },
  }),
);

app.post("/api/run", async (c) => {
  await forward(c.env);
  return c.json({ ok: true });
});

app.get("/api/status", async (c) => {
  const db = c.env.DB;
  const [lastId, count, { results: latest }] = await Promise.all([
    db
      .prepare("SELECT value FROM state WHERE key = 'last_id'")
      .first<string>("value"),
    db.prepare("SELECT count(*) AS n FROM posts").first<number>("n"),
    db
      .prepare(
        "SELECT x_id, bsky_uri, created_at FROM posts ORDER BY created_at DESC LIMIT 5",
      )
      .all(),
  ]);
  return c.json({ lastId, forwarded: count, latest });
});

export default {
  fetch: app.fetch,
  async scheduled(_controller, env) {
    await forward(env);
  },
} satisfies ExportedHandler<Env>;
