import { z } from "zod";
import { InvalidPathError, normalizeNotePath } from "./note-path";

export const NotePath = z
  .string()
  .min(4)
  .max(255)
  .regex(/\.md$/)
  .transform((input, ctx) => {
    try {
      return normalizeNotePath(input);
    } catch (error) {
      if (!(error instanceof InvalidPathError)) throw error;
      ctx.addIssue({ code: "custom", message: error.message });
      return z.NEVER;
    }
  });
export type NotePath = z.infer<typeof NotePath>;

export const Iso = z.iso.datetime();

// ---- Ancla (TextQuoteSelector) ----
export const Anchor = z.object({
  exact: z.string().min(1).max(4000),
  prefix: z.string().max(32),
  suffix: z.string().max(32),
});
export type Anchor = z.infer<typeof Anchor>;

// Rango resuelto en el texto actual, en unidades UTF-16 (índices de string JS).
export const Range = z.object({ from: z.number().int().min(0), to: z.number().int().min(0) });
export type Range = z.infer<typeof Range>;

// ---- Autores ----
export const Author = z.string().min(1).max(100);
export type Author = z.infer<typeof Author>;

// ---- Comentarios ----
export const CommentKind = z.enum(["question", "challenge", "explanation", "suggestion"]);
export type CommentKind = z.infer<typeof CommentKind>;
export const CommentStatus = z.enum(["open", "resolved", "orphaned"]);
export type CommentStatus = z.infer<typeof CommentStatus>;

export const ThreadMessage = z.object({
  author: Author,
  body: z.string().min(1).max(20_000),
  at: Iso,
});
export type ThreadMessage = z.infer<typeof ThreadMessage>;

export const Comment = z.object({
  id: z.string().regex(/^c_[0-9A-Z]{26}$/),
  anchor: Anchor,
  author: Author,
  kind: CommentKind,
  status: CommentStatus,
  suggestion: z.string().max(20_000).optional(),
  thread: z.array(ThreadMessage).min(1),
  createdAt: Iso,
  resolvedAt: Iso.optional(),
});
export type Comment = z.infer<typeof Comment>;

export const CommentsFile = z.object({
  version: z.literal(1),
  comments: z.array(Comment),
});
export type CommentsFile = z.infer<typeof CommentsFile>;

// ---- Dibujos ----
export const Drawing = z.object({
  id: z.string().regex(/^d_[0-9A-Z]{26}$/),
  anchor: Anchor,
  title: z.string().min(1).max(200),
  author: Author,
  file: z.string(),
  createdAt: Iso,
});
export type Drawing = z.infer<typeof Drawing>;

export const DrawingsFile = z.object({ version: z.literal(1), drawings: z.array(Drawing) });
export type DrawingsFile = z.infer<typeof DrawingsFile>;

// ---- Modelos ----
export const ProviderId = z.string().regex(/^[a-z0-9][a-z0-9-]{0,31}$/);
export type ProviderId = z.infer<typeof ProviderId>;

const ApiKeyEnv = z.string().regex(/^[A-Z][A-Z0-9_]*_API_KEY$/);

const ModelList = z.array(z.string().min(1).max(200)).max(100).default([]);

export type ThinkingStyle = "none" | "chat-template" | "reasoning-effort";

export const ProviderConfig = z.discriminatedUnion("kind", [
  z.object({
    id: ProviderId,
    kind: z.literal("openai-compatible"),
    baseURL: z.url(),
    apiKeyEnv: ApiKeyEnv,
    thinking: z.enum(["none", "chat-template", "reasoning-effort"]).default("none"),
    models: ModelList,
  }),
  z.object({
    id: ProviderId,
    kind: z.literal("ollama"),
    baseURL: z.url().default("http://127.0.0.1:11434/v1"),
  }),
  z.object({
    id: ProviderId,
    kind: z.literal("anthropic"),
    apiKeyEnv: ApiKeyEnv.default("ANTHROPIC_API_KEY"),
    models: ModelList,
  }),
  // Motor Claude Code vía Agent SDK (§12.7). Sin key: la credencial la resuelve Claude Code.
  z
    .object({
      id: ProviderId,
      kind: z.literal("claude-code"),
      models: z
        .array(z.string().min(1).max(200))
        .max(100)
        .default(["claude-sonnet-5-5", "claude-opus-5-5", "claude-haiku-5-5"]),
      effort: z.enum(["low", "medium", "high", "xhigh", "max"]).default("medium"),
      sessionIdleMinutes: z.number().int().min(1).max(240).default(15),
      maxSessions: z.number().int().min(1).max(10).default(3),
    })
    .strict(),
]);
export type ProviderConfig = z.infer<typeof ProviderConfig>;

export const ModelRef = z.object({ provider: ProviderId, model: z.string().min(1).max(200) });
export type ModelRef = z.infer<typeof ModelRef>;

// ---- Parámetros de generación (§12.5) ----
export const ThinkingParams = z
  .object({
    enabled: z.boolean(),
    budgetTokens: z.number().int().min(128).max(131072).optional(),
  })
  .strict();
export type ThinkingParams = z.infer<typeof ThinkingParams>;

export const GenerationParams = z
  .object({
    temperature: z.number().min(0).max(2).optional(),
    topP: z.number().gt(0).max(1).optional(),
    maxOutputTokens: z.number().int().min(256).max(131072).optional(),
    thinking: ThinkingParams.optional(),
    thinkingStyle: z.enum(["none", "chat-template", "reasoning-effort"]).optional(),
  })
  .strict()
  .superRefine((params, ctx) => {
    const { thinking, maxOutputTokens } = params;
    if (!thinking || thinking.budgetTokens === undefined) return;
    if (!thinking.enabled) {
      ctx.addIssue({
        code: "custom",
        message: "budgetTokens solo aplica con thinking.enabled",
        path: ["thinking", "budgetTokens"],
      });
    } else if (maxOutputTokens !== undefined && thinking.budgetTokens > maxOutputTokens) {
      ctx.addIssue({
        code: "custom",
        message: "budgetTokens no puede superar maxOutputTokens",
        path: ["thinking", "budgetTokens"],
      });
    }
  });
export type GenerationParams = z.infer<typeof GenerationParams>;

// ---- Settings por nota ----
export const AiMode = z.enum(["comment", "write"]);
export type AiMode = z.infer<typeof AiMode>;

export const NoteSettings = z.object({
  version: z.literal(1),
  mode: AiMode.default("comment"),
  instructions: z.string().max(4000).default(""),
  model: ModelRef.optional(),
});
export type NoteSettings = z.infer<typeof NoteSettings>;

export const RouterConfig = z
  .object({
    kind: z.enum(["off", "laya", "jev"]).default("off"),
    threshold: z.number().min(0.5).max(0.99).default(0.6),
    timeoutMs: z.number().int().min(100).max(60_000).optional(),
  })
  .strict();
export type RouterConfig = z.infer<typeof RouterConfig>;

export const MemoryConfig = z
  .object({
    enabled: z.boolean().default(true),
    model: ModelRef.optional(),
    personaInGit: z.boolean().default(true),
  })
  .strict();
export type MemoryConfig = z.infer<typeof MemoryConfig>;

export const BuddyConfig = z
  .object({
    enabled: z.boolean().default(false),
    cooldownMinutes: z.number().min(0).max(1440).default(10),
  })
  .strict();
export type BuddyConfig = z.infer<typeof BuddyConfig>;

// ---- Config global (.notes-app/config.json) — NUNCA contiene secretos ----
export const AppConfig = z
  .object({
    version: z.literal(1),
    user: z.object({ name: z.string().min(1), email: z.email() }),
    defaultModel: ModelRef,
    providers: z.array(ProviderConfig).min(1),
    autosaveCommitSeconds: z.number().int().min(5).max(3600).default(30),
    maxAgentSteps: z.number().int().min(1).max(20).default(8),
    generation: z.record(z.string().min(3).max(233), GenerationParams).default({}),
    router: RouterConfig.default({ kind: "off", threshold: 0.6 }),
    memory: MemoryConfig.default({ enabled: true, personaInGit: true }),
    buddy: BuddyConfig.default({ enabled: false, cooldownMinutes: 10 }),
  })
  .strict()
  .superRefine((config, ctx) => {
    const seen = new Set<string>();
    config.providers.forEach((provider, index) => {
      if (seen.has(provider.id)) {
        ctx.addIssue({
          code: "custom",
          message: `id de proveedor repetido: ${provider.id}`,
          path: ["providers", index, "id"],
        });
      }
      seen.add(provider.id);
    });
    if (!seen.has(config.defaultModel.provider)) {
      ctx.addIssue({
        code: "custom",
        message: `defaultModel.provider no existe entre los proveedores: ${config.defaultModel.provider}`,
        path: ["defaultModel", "provider"],
      });
    }
  });
export type AppConfig = z.infer<typeof AppConfig>;

// ---- Nota tal como la entrega la API ----
export const NoteView = z.object({
  path: NotePath,
  content: z.string(),
  hash: z.string(),
  settings: NoteSettings,
  comments: z.array(Comment.extend({ range: Range.nullable() })),
  drawings: z.array(Drawing.extend({ range: Range.nullable(), svg: z.string() })),
});
export type NoteView = z.infer<typeof NoteView>;

// ---- Historial ----
export const CommitInfo = z.object({
  sha: z.string(),
  author: z.object({ name: z.string(), email: z.string() }),
  isAi: z.boolean(),
  message: z.string(),
  at: Iso,
  revertible: z.boolean(),
});
export type CommitInfo = z.infer<typeof CommitInfo>;

// ---- Uso de tokens ----
export const Usage = z.object({
  inputTokens: z.number().int().nullable(),
  outputTokens: z.number().int().nullable(),
  totalTokens: z.number().int().nullable(),
});
export type Usage = z.infer<typeof Usage>;

// ---- Turnos de IA (§5.3) ----
const Selection = z.object({
  text: z.string().min(1).max(4000),
  range: Range,
});

export const ThinkHint = z.enum(["explicar", "cuestionar", "dibujar", "sugerir"]);
export type ThinkHint = z.infer<typeof ThinkHint>;

export const TurnRequest = z.discriminatedUnion("action", [
  z.object({ action: z.literal("review"), path: NotePath }),
  z.object({
    action: z.enum(["explain", "challenge", "deepen", "draw"]),
    path: NotePath,
    selection: Selection,
  }),
  z.object({
    action: z.literal("ask"),
    path: NotePath,
    selection: Selection,
    question: z.string().min(1).max(4000),
  }),
  z.object({ action: z.literal("chat"), path: NotePath, message: z.string().min(1).max(20_000) }),
  z.object({ action: z.literal("think"), path: NotePath, selection: Selection.optional(), hint: ThinkHint.optional() }),
]);
export type TurnRequest = z.infer<typeof TurnRequest>;

// ---- Herramientas del agente (§7.2) ----
const Quote = z
  .string()
  .min(1)
  .max(4000)
  .describe("Texto copiado literalmente de la nota. Debe aparecer una sola vez.");

export const toolSchemas = {
  read_note: z
    .object({})
    .describe("Devuelve el contenido actual de la nota y los comentarios abiertos."),

  comment: z.object({
    quote: Quote,
    kind: CommentKind,
    body: z.string().min(1).max(4000),
    suggestion: z
      .string()
      .max(20_000)
      .optional()
      .describe("Solo si kind es 'suggestion': el texto que reemplazaría a la cita."),
  }),

  reply_comment: z.object({
    commentId: z.string().regex(/^c_[0-9A-Z]{26}$/),
    body: z.string().min(1).max(4000),
  }),

  draw: z.object({
    quote: Quote.describe("Cita del párrafo bajo el que va el dibujo."),
    title: z.string().min(1).max(200),
    svg: z
      .string()
      .min(1)
      .max(100_000)
      .describe(
        "SVG de solo trazos, viewBox='0 0 640 H' con H<=960. Elementos: path, line, polyline, circle, text. Sin rellenos.",
      ),
  }),

  replace: z.object({ old_text: Quote, new_text: z.string().max(20_000) }),
  insert_after: z.object({ anchor_text: Quote, new_text: z.string().min(1).max(20_000) }),
  insert_before: z.object({ anchor_text: Quote, new_text: z.string().min(1).max(20_000) }),
  delete: z.object({ old_text: Quote }),
};
