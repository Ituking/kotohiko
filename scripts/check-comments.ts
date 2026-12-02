import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { findScriptComments, findYamlComments } from "./comments.ts";

const GENERATED = new Set(["worker-configuration.d.ts", "package-lock.json"]);

const files = execFileSync(
  "git",
  ["ls-files", "--cached", "--others", "--exclude-standard"],
  {
    encoding: "utf8",
  },
)
  .split("\n")
  .filter((file) => file && !GENERATED.has(file));

const found: string[] = [];
for (const file of files) {
  const find = /\.(ts|js|mjs|json|jsonc)$/.test(file)
    ? findScriptComments
    : /\.ya?ml$/.test(file)
      ? findYamlComments
      : null;
  if (!find) continue;
  for (const line of find(readFileSync(file, "utf8")))
    found.push(`${file}:${line}`);
}

if (found.length > 0) {
  console.error(`Comments are not allowed:\n${found.join("\n")}`);
  process.exit(1);
}
