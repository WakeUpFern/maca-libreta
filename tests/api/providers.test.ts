import { afterEach, describe, expect, it, vi } from "vitest";
import { GET as getProviders } from "../../src/app/api/providers/route";
import { AppConfig } from "../../src/core/schemas";
import { claudeCodeStatus } from "../../src/server/engines/claude-code";
import { openVault, request, USER, type Vault } from "./helpers";

vi.mock("../../src/server/engines/claude-code", async (original) => ({
  ...(await original<typeof import("../../src/server/engines/claude-code")>()),
  claudeCodeStatus: vi.fn(),
}));

const CONFIG = AppConfig.parse({
  version: 1,
  user: USER,
  defaultModel: { provider: "claude", model: "claude-sonnet-5-5" },
  providers: [{ id: "claude", kind: "claude-code", models: ["claude-sonnet-5-5"] }],
});
let vault: Vault;

afterEach(() => vault.cleanup());

describe("GET /api/providers con claude-code", () => {
  it.each([true, false])("configured refleja claudeCodeStatus (%s) y solo trae id, configured y models", async (available) => {
    vi.mocked(claudeCodeStatus).mockResolvedValue({ available });
    vault = await openVault({ config: CONFIG });
    const body = (await (await getProviders(request("GET", "/api/providers"))).json()) as { providers: unknown[] };
    expect(body.providers).toEqual([{ id: "claude", configured: available, models: ["claude-sonnet-5-5"] }]);
  });
});
