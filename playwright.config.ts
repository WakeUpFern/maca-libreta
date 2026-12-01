import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defineConfig } from "@playwright/test";

const PORT = 3100;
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
  webServer: {
    command: `pnpm exec next dev --hostname 127.0.0.1 --port ${PORT}`,
    url: `http://127.0.0.1:${PORT}`,
    reuseExistingServer: false,
    timeout: 120_000,
    env: {
      MACA_VAULT_DIR: vaultDir,
      MACA_TEST_MODEL: "mock",
    },
  },
});
