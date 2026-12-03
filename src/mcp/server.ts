import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { CommentKind } from "../core/schemas";
import { MacaError, type MacaClient } from "./client";
import type { ExternalOp } from "../core/agent/external";

const ruta = z.string().min(1).describe("Ruta de la nota en la libreta, p. ej. `ideas/viaje.md`.");
const cita = z
  .string()
  .min(1)
  .max(4000)
  .describe("Texto copiado literalmente de la nota. Debe aparecer una sola vez.");

async function run(fn: () => Promise<unknown>): Promise<CallToolResult> {
  try {
    const data = await fn();
    return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
  } catch (e) {
    if (e instanceof MacaError) {
      return { isError: true, content: [{ type: "text", text: `${e.code}: ${e.message}` }] };
    }
    const message = e instanceof Error ? e.message : String(e);
    return { isError: true, content: [{ type: "text", text: `error_interno: ${message}` }] };
  }
}

type EditOperation = "replace" | "insert_after" | "insert_before" | "delete";

function buildEditOp(
  operacion: EditOperation,
  a: { texto_viejo?: string; texto_nuevo?: string; ancla?: string },
): ExternalOp {
  const need = (value: string | undefined, name: string): string => {
    if (value === undefined) {
      throw new MacaError(
        "invalid_input",
        `La operación ${operacion} requiere el parámetro ${name}.`,
        0,
      );
    }
    return value;
  };
  switch (operacion) {
    case "replace":
      return {
        tool: "replace",
        input: {
          old_text: need(a.texto_viejo, "texto_viejo"),
          new_text: need(a.texto_nuevo, "texto_nuevo"),
        },
      };
    case "delete":
      return { tool: "delete", input: { old_text: need(a.texto_viejo, "texto_viejo") } };
    case "insert_after":
    case "insert_before":
      return {
        tool: operacion,
        input: {
          anchor_text: need(a.ancla, "ancla"),
          new_text: need(a.texto_nuevo, "texto_nuevo"),
        },
      };
  }
}

export function createMcpServer(client: MacaClient): McpServer {
  const server = new McpServer({ name: "maca-libreta", version: "0.0.0" });

  server.registerTool(
    "listar_notas",
    {
      description:
        "Lista las notas de la libreta de Maca con su ruta, fecha de actualización y modo (write o comment).",
      inputSchema: {
        carpeta: z.string().optional().describe("Prefijo de ruta para filtrar, p. ej. `ideas/`."),
      },
    },
    ({ carpeta }) =>
      run(async () => {
        const { notes } = await client.listNotes();
        return { notes: carpeta ? notes.filter((n) => n.path.startsWith(carpeta)) : notes };
      }),
  );

  server.registerTool(
    "leer_nota",
    {
      description:
        "Lee una nota: su texto, su modo (write o comment) y sus comentarios abiertos con sus hilos.",
      inputSchema: { ruta },
    },
    ({ ruta }) => run(() => client.readNote(ruta)),
  );

  server.registerTool(
    "buscar",
    {
      description:
        "Busca un texto en todas las notas, sin distinguir mayúsculas ni acentos. Devuelve ruta, línea y fragmento.",
      inputSchema: {
        consulta: z.string().min(1).max(200).describe("Texto a buscar."),
        limite: z
          .number()
          .int()
          .min(1)
          .max(100)
          .optional()
          .describe("Máximo de resultados (30 por defecto)."),
      },
    },
    ({ consulta, limite }) => run(() => client.search(consulta, limite)),
  );

  server.registerTool(
    "comentar",
    {
      description:
        "Deja un comentario anclado a una cita de la nota. No modifica el texto de la nota, así que funciona en cualquier modo.",
      inputSchema: {
        ruta,
        cita,
        tipo: CommentKind.describe("question, challenge, explanation o suggestion."),
        texto: z.string().min(1).max(4000).describe("Cuerpo del comentario."),
        sugerencia: z
          .string()
          .max(20_000)
          .optional()
          .describe("Solo si tipo es suggestion: el texto que reemplazaría a la cita."),
      },
    },
    ({ ruta, cita, tipo, texto, sugerencia }) =>
      run(() =>
        client.applyOp(ruta, {
          tool: "comment",
          input: { quote: cita, kind: tipo, body: texto, suggestion: sugerencia },
        }),
      ),
  );

  server.registerTool(
    "responder",
    {
      description: "Responde en el hilo de un comentario existente.",
      inputSchema: {
        ruta,
        id: z
          .string()
          .describe("Id del comentario, p. ej. `c_01H...`, tal como lo devuelve leer_nota."),
        texto: z.string().min(1).max(4000).describe("Cuerpo de la respuesta."),
      },
    },
    ({ ruta, id, texto }) =>
      run(() =>
        client.applyOp(ruta, { tool: "reply_comment", input: { commentId: id, body: texto } }),
      ),
  );

  server.registerTool(
    "editar",
    {
      description:
        "Edita el texto de una nota. Solo funciona en notas en modo escribir; en modo comentar responde tool_not_allowed y no cambia nada. Cada edición es un commit propio que se puede revertir.",
      inputSchema: {
        ruta,
        operacion: z
          .enum(["replace", "insert_after", "insert_before", "delete"])
          .describe(
            "replace: usa texto_viejo y texto_nuevo. insert_after e insert_before: usan ancla y texto_nuevo. delete: usa texto_viejo.",
          ),
        texto_viejo: cita
          .optional()
          .describe("Para replace y delete: texto literal y único a cambiar o borrar."),
        texto_nuevo: z
          .string()
          .max(20_000)
          .optional()
          .describe("Para replace, insert_after e insert_before."),
        ancla: cita
          .optional()
          .describe("Para insert_after e insert_before: texto literal y único junto al que insertar."),
      },
    },
    ({ ruta, operacion, texto_viejo, texto_nuevo, ancla }) =>
      run(async () =>
        client.applyOp(ruta, buildEditOp(operacion, { texto_viejo, texto_nuevo, ancla })),
      ),
  );

  server.registerTool(
    "crear_nota",
    {
      description:
        "Crea una nota nueva con el texto dado, en un commit propio. Falla con note_exists si la ruta ya existe.",
      inputSchema: {
        ruta,
        texto: z.string().max(200_000).describe("Contenido inicial en Markdown."),
      },
    },
    ({ ruta, texto }) => run(() => client.createNote(ruta, texto)),
  );

  return server;
}
