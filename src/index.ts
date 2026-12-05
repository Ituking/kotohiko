import { Hono } from "hono";
import { forward } from "./forward.ts";

export const app = new Hono<{ Bindings: Env }>();

app.use("/api/*", async (c, next) => {
  const ctx = c.executionCtx as ExecutionContext;
  if (!ctx.access) return c.text("Unauthorized", 401);
  await next();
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
