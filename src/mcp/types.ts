import type { z } from "zod";
import type { toolSchemas } from "../core/schemas";

export type ExternalOp =
  | { tool: "comment"; input: z.infer<typeof toolSchemas.comment> }
  | { tool: "reply_comment"; input: z.infer<typeof toolSchemas.reply_comment> }
  | { tool: "replace"; input: z.infer<typeof toolSchemas.replace> }
  | { tool: "insert_after"; input: z.infer<typeof toolSchemas.insert_after> }
  | { tool: "insert_before"; input: z.infer<typeof toolSchemas.insert_before> }
  | { tool: "delete"; input: z.infer<typeof toolSchemas.delete> };
