import { expect, test } from "vitest";
import { findWranglerUsage } from "../scripts/cf.ts";

const base = (): Map<string, string> =>
  new Map([
    ["cloudflare.config.ts", ""],
    [
      "package.json",
      JSON.stringify({ scripts: { dev: "cf dev", deploy: "cf deploy" } }),
    ],
    [".github/workflows/deploy.yml", "      - run: npm run deploy"],
  ]);

test("passes a cf project", () => {
  expect(findWranglerUsage(base())).toEqual([]);
});

test("requires cloudflare.config.ts", () => {
  const files = base();
  files.delete("cloudflare.config.ts");
  expect(findWranglerUsage(files)).toEqual(["cloudflare.config.ts is missing"]);
});

test("rejects Wrangler config and generated types", () => {
  const files = base();
  files.set("wrangler.jsonc", "{}");
  files.set("worker-configuration.d.ts", "");
  expect(findWranglerUsage(files)).toEqual([
    "wrangler.jsonc: Wrangler configuration is not allowed",
    "worker-configuration.d.ts: Wrangler configuration is not allowed",
  ]);
});

test("rejects wrangler in package scripts and workflows", () => {
  const files = base();
  files.set(
    "package.json",
    JSON.stringify({ scripts: { deploy: "wrangler deploy" } }),
  );
  files.set(
    ".github/workflows/deploy.yml",
    "steps:\n      - run: npx wrangler deploy",
  );
  expect(findWranglerUsage(files)).toEqual([
    'package.json: script "deploy" runs wrangler',
    ".github/workflows/deploy.yml:2: runs wrangler",
  ]);
});
