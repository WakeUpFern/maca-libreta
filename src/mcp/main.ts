import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { macaClient } from "./client";
import { createMcpServer } from "./server";

const AGENT_NAME = /^[a-z0-9][a-z0-9-]{0,31}$/;

async function main(): Promise<void> {
  const baseUrl = process.env.MACA_URL || "http://127.0.0.1:3000";
  const agent = process.env.MACA_AGENT_NAME || "claude-externo";
  if (!AGENT_NAME.test(agent)) {
    process.stderr.write(
      `MACA_AGENT_NAME inválido: "${agent}". Usa minúsculas, números y guiones (máximo 32, empezando por letra o número).\n`,
    );
    process.exit(1);
  }
  const server = createMcpServer(macaClient({ baseUrl, agent }));
  await server.connect(new StdioServerTransport());
  process.stderr.write(`maca-libreta MCP listo (${baseUrl}, agente ${agent})\n`);
}

main().catch((e: unknown) => {
  process.stderr.write(`${e instanceof Error ? e.message : String(e)}\n`);
  process.exit(1);
});
