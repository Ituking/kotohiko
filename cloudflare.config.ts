import { defineConfig } from "cf/config";

export default defineConfig({
  worker: {
    name: "kotohiko",
    compatibilityDate: "2026-12-01",
    entrypoint: "src/index.ts",
    observability: {
      enabled: true,
    },
  },
});
