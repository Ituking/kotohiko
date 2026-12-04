import { Hono } from "hono";
import { forward } from "./forward.ts";

export const app = new Hono<{ Bindings: Env }>();

export default {
  fetch: app.fetch,
  async scheduled(_controller, env) {
    await forward(env);
  },
} satisfies ExportedHandler<Env>;
