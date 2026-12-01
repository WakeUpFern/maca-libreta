import { z } from "zod";
import { ModelRef, NoteSettings } from "../../../../core/schemas";
import { getContext } from "../../../../server/context";
import { json, notePathParam, readJson, route } from "../../../../server/http";
import { readSettings, serializeSettings, settingsFile } from "../../../../server/notes";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SettingsPatch = z
  .object({
    mode: NoteSettings.shape.mode,
    instructions: NoteSettings.shape.instructions,
    model: ModelRef.nullable(),
  })
  .partial()
  .strict();

export const PUT = route(async (request) => {
  const { repo, config } = await getContext();
  const path = notePathParam(request);
  const patch = await readJson(request, SettingsPatch);
  return json(
    await repo.withLock(async () => {
      const current = await readSettings(repo, path);
      const { model, ...rest } = patch;
      const next = NoteSettings.parse({
        ...current,
        ...rest,
        model: model === undefined ? current.model : (model ?? undefined),
      });
      await repo.commitFiles(
        [{ path: settingsFile(path), content: serializeSettings(next) }],
        config.user,
        `docs: ajustes de ${path}`,
      );
      return next;
    }),
  );
});
