import type { z } from "zod";
import type { ProviderConfig, Usage } from "../schemas";
import type { ToolMode, TurnEvent } from "./events";
import type { ToolHandlers } from "./tools";

/** Lo que un motor necesita para correr un turno (§12.7.2). El motor nunca toca el disco ni TurnState. */
export type EngineTurn = {
  turnId: string;
  notePath: string;
  mode: ToolMode;
  system: string;
  prompt: string;
  /** Ya filtradas por modo (§7.3). */
  tools: ToolHandlers;
  maxSteps: number;
  signal?: AbortSignal;
  /** Solo text.delta, reasoning.delta, tool.call, tool.result y rate.wait. */
  emit: (event: TurnEvent) => void;
};

export type EngineTurnResult = {
  status: "ok" | "aborted";
  usage: Usage;
  /** Respuestas del modelo más reintentos por límite. */
  requests: number;
};

export type EngineErrorCode = "engine_unavailable" | "rate_limited" | "provider_error" | "model_unsupported" | "model_error";

/** Lo que el motor gastó antes de fallar: el uso de los pasos completos y las peticiones hechas. */
export type EngineSpent = Pick<EngineTurnResult, "usage" | "requests">;

export class EngineError extends Error {
  constructor(
    readonly code: EngineErrorCode,
    /** En español, sin credenciales ni cuerpos de petición. */
    message: string,
    /** Solo si hubo al menos una respuesta del modelo o una espera por límite. */
    readonly partial?: EngineSpent,
  ) {
    super(message);
    this.name = "EngineError";
  }
}

export interface Engine {
  readonly kind: ProviderConfig["kind"];
  /** Un turno con herramientas. Debe terminar o lanzar; nunca escribe a disco. */
  runTurn(turn: EngineTurn): Promise<EngineTurnResult>;
  /** Una llamada sin herramientas con salida validada por Zod (consolidación de memoria, §9.7). */
  complete<S extends z.ZodType>(args: { system: string; prompt: string; schema: S; signal?: AbortSignal }): Promise<z.infer<S>>;
  /** Cierra sesiones y procesos. Lo llama el servidor al apagarse. */
  close(): Promise<void>;
}
