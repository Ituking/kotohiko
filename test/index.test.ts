import { exports } from "cloudflare:workers";
import { expect, test } from "vitest";

test("unknown paths return 404", async () => {
  const res = await exports.default.fetch("http://example.com/unknown");
  expect(res.status).toBe(404);
});
