import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { type TurnEvent, runTurn } from "../../../src/core/agent/turn";
import { openNotesRepo, sha256 } from "../../../src/core/notes-repo";
import { AppConfig, CommentsFile, type ModelRef, ProviderConfig } from "../../../src/core/schemas";
import { claudeCodeEngine } from "../../../src/server/engines/claude-code";

const USER = { name: "Fer", email: "fer@example.com" };
const MODEL_REF: ModelRef = { provider: "claude", model: "claude-haiku-5-5" };
const NOTE = "e10/prueba.md";
const TEXT = "# Viaje\n\nQuiero ir a Japón en invierno porque es más barato.\nNo sé si me alcanza el tiempo para Kioto.\n";

// E10 (§12.7.6): gasta cuota real de Claude Code. Se corre a mano con MACA_CLAUDE_CODE=1 y una sesión iniciada.
describe.runIf(process.env.MACA_CLAUDE_CODE === "1")("@claude-code E10: think real", () => {
  it("deja 0 a 2 comentarios y ningún cambio al .md", { timeout: 180_000 }, async () => {
    const dir = await mkdtemp(join(tmpdir(), "maca-e10-"));
    const provider = ProviderConfig.parse({ id: "claude", kind: "claude-code", effort: "low" });
    if (provider.kind !== "claude-code") throw new Error("se esperaba claude-code");
    const engine = claudeCodeEngine(provider, MODEL_REF.model);
    const repo = await openNotesRepo({ dir, user: USER, autosaveCommitSeconds: 3600 });
    try {
      await repo.createNote(NOTE, TEXT);
      const events: TurnEvent[] = [];
      const result = await runTurn({
        repo,
        input: { action: "think", path: NOTE },
        engine,
        modelRef: MODEL_REF,
        config: AppConfig.parse({ version: 1, user: USER, defaultModel: MODEL_REF, providers: [provider], memory: { enabled: false } }),
        emit: (event) => events.push(event),
      });

      process.stdout.write(`E10 eventos: ${JSON.stringify(events.map((e) => (e.type === "error" ? `error:${e.code}` : e.type)))}\n`);
      expect(["ok", "noop"]).toContain(result.status);
      expect(sha256(await readFile(join(dir, NOTE), "utf8"))).toBe(sha256(TEXT));
      const comments = CommentsFile.parse(JSON.parse((await repo.readFile(`${NOTE}.meta/comments.json`)) ?? '{"version":1,"comments":[]}'));
      expect(comments.comments.length).toBeLessThanOrEqual(2);
    } finally {
      await engine.close();
      await repo.close();
      await rm(dir, { recursive: true, force: true });
    }
  });
});
