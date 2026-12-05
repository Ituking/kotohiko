import { bindings, defineConfig, triggers } from "cf/config";

export default defineConfig({
  worker: {
    name: "kotohiko",
    compatibilityDate: "2026-12-01",
    entrypoint: "src/index.ts",
    observability: {
      enabled: true,
    },
    env: {
      DB: bindings.d1({ name: "kotohiko" }),
      X_USER_ID: bindings.secret(),
      SOCIALDATA_API_KEY: bindings.secret(),
      BSKY_HANDLE: bindings.secret(),
      BSKY_APP_PASSWORD: bindings.secret(),
      ADMIN_TOKEN: bindings.secret(),
    },
    triggers: [triggers.scheduled({ schedule: "*/15 * * * *" })],
  },
});
