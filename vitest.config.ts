import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [
    cloudflareTest(async () => ({
      config: "./cloudflare.config.ts",
      miniflare: {
        bindings: {
          TEST_MIGRATIONS: await readD1Migrations("./migrations"),
          X_USER_ID: "1",
          SOCIALDATA_API_KEY: "socialdata-key",
          BSKY_HANDLE: "me.bsky.social",
          BSKY_APP_PASSWORD: "app-password",
          ADMIN_TOKEN: "admin-token",
        },
      },
    })),
  ],
  test: {
    setupFiles: ["./test/apply-migrations.ts"],
  },
});
