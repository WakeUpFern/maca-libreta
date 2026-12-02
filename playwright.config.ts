import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defineConfig } from "@playwright/test";

const PORT = 3100;
const ROUTER_PORT = 3101;
// Los workers de prueba heredan esta variable y siembran notas directo en el vault.
const vaultDir = (process.env.MACA_E2E_VAULT ??= mkdtempSync(join(tmpdir(), "maca-e2e-")));

export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: false,
  workers: 1,
  reporter: "list",
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    deviceScaleFactor: 1,
    trace: "off",
  },
  webServer: [
    {
      command: "node tests/e2e/router-falso.mjs",
      url: `http://127.0.0.1:${ROUTER_PORT}/health`,
      reuseExistingServer: false,
      timeout: 30_000,
      env: { MACA_FAKE_ROUTER_PORT: String(ROUTER_PORT) },
    },
    {
      command: `pnpm exec next dev --hostname 127.0.0.1 --port ${PORT}`,
      url: `http://127.0.0.1:${PORT}`,
      reuseExistingServer: false,
      timeout: 120_000,
      env: {
        MACA_VAULT_DIR: vaultDir,
        MACA_TEST_MODEL: "mock",
        MACA_ROUTER_URL: `http://127.0.0.1:${ROUTER_PORT}`,
      },
    },
  ],
});
