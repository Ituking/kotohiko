const WRANGLER_FILES =
  /(^|\/)(wrangler\.(json|jsonc|toml)|worker-configuration\.d\.ts)$/;
const WRANGLER_COMMAND = /\bwrangler\b/;

export function findWranglerUsage(files: Map<string, string>): string[] {
  const found: string[] = [];
  if (!files.has("cloudflare.config.ts"))
    found.push("cloudflare.config.ts is missing");
  for (const [file, content] of files) {
    if (WRANGLER_FILES.test(file)) {
      found.push(`${file}: Wrangler configuration is not allowed`);
    } else if (file === "package.json") {
      const scripts: Record<string, string> = JSON.parse(content).scripts ?? {};
      for (const [name, command] of Object.entries(scripts)) {
        if (WRANGLER_COMMAND.test(command))
          found.push(`package.json: script "${name}" runs wrangler`);
      }
    } else if (/^\.github\/workflows\/.+\.ya?ml$/.test(file)) {
      content.split("\n").forEach((line, index) => {
        if (WRANGLER_COMMAND.test(line))
          found.push(`${file}:${index + 1}: runs wrangler`);
      });
    }
  }
  return found;
}
