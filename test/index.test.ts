import { env } from "cloudflare:workers";
import { expect, test } from "vitest";
import { app } from "../src/index.ts";

test("unknown paths return 404", async () => {
  const res = await app.request("/unknown", {}, env);
  expect(res.status).toBe(404);
});
