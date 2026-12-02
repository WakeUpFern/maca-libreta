import { z } from "zod";
import { memoryPathOf, PERSONA_PATH } from "../../../core/context-files";
import { normalizeNotePath } from "../../../core/paths";
import { getContext } from "../../../server/context";
import { json, readJson, route } from "../../../server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_CHARS = 50_000;

const Folder = z.string().max(240).default("");

const SaveMemory = z
  .object({ kind: z.enum(["memory", "persona"]), folder: Folder, content: z.string().max(MAX_CHARS) })
  .strict();

/** `.maca/memoria.md` de una carpeta; "" es la raíz. Valida la carpeta como segmentos de ruta de nota. */
function memoryPathOfFolder(folder: string): string {
  const probe = normalizeNotePath(folder === "" ? "x.md" : `${folder}/x.md`);
  return memoryPathOf(probe);
}

export const GET = route(async (request) => {
  const { repo } = await getContext();
  const folder = Folder.parse(new URL(request.url).searchParams.get("folder") ?? undefined);
  const [memory, persona] = await Promise.all([
    repo.readVaultFile(memoryPathOfFolder(folder)),
    repo.readVaultFile(PERSONA_PATH),
  ]);
  return json({ memory, persona });
});

export const PUT = route(async (request) => {
  const { repo, config } = await getContext();
  const body = await readJson(request, SaveMemory);
  const path = body.kind === "memory" ? memoryPathOfFolder(body.folder) : PERSONA_PATH;
  const file = { path, content: body.content };
  if (body.kind === "persona" && !config.memory.personaInGit) {
    await repo.writeUntracked([file]);
    return json({ sha: null });
  }
  const message = body.kind === "memory" ? "docs: edita la memoria de la carpeta" : "docs: edita tu perfil";
  const { sha } = await repo.commitFiles([file], config.user, message);
  return json({ sha });
});
