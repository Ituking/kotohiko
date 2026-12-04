import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { findWranglerUsage } from "./cf.ts";

const files = new Map(
  execFileSync(
    "git",
    ["ls-files", "--cached", "--others", "--exclude-standard"],
    { encoding: "utf8" },
  )
    .split("\n")
    .filter(Boolean)
    .map((file) => [file, readFileSync(file, "utf8")]),
);

const found = findWranglerUsage(files);
if (found.length > 0) {
  console.error(`Use the cf CLI instead of Wrangler:\n${found.join("\n")}`);
  process.exit(1);
}
