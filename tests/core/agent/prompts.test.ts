import { describe, expect, it } from "vitest";
import { cargarComportamiento } from "../../../src/core/agent/comportamiento";
import type { TurnInput } from "../../../src/core/agent/events";
import { DRAWING_EXAMPLES, DRAWING_GUIDE, actionMessage, systemPrompt } from "../../../src/core/agent/prompts";
import { checkLayout } from "../../../src/core/svg-layout";
import { sanitizeSvg } from "../../../src/core/svg-sanitize";

describe("guía de dibujo", () => {
  it("comentar y escribir la incluyen; apply no", () => {
    expect(systemPrompt("comment", "")).toContain(DRAWING_GUIDE);
    expect(systemPrompt("write", "")).toContain(DRAWING_GUIDE);
    expect(systemPrompt("apply", "")).not.toContain(DRAWING_GUIDE);
  });

  it.each(DRAWING_EXAMPLES.map((svg, index) => [index + 1, svg] as const))(
    "el ejemplo %i pasa sanitizeSvg y checkLayout sin problemas",
    (_n, svg) => {
      expect(DRAWING_GUIDE).toContain(svg);
      const clean = sanitizeSvg(svg);
      expect(clean.ok).toBe(true);
      if (!clean.ok) return;
      expect(clean.elementCount).toBeGreaterThanOrEqual(4);
      expect(checkLayout(clean.svg)).toEqual([]);
    },
  );

  it("la acción draw pide pensar antes de dibujar", () => {
    const message = actionMessage(
      { action: "draw", path: "n.md", selection: { text: "fin", range: { from: 0, to: 3 } } },
      { content: "fin", comments: [] },
    );
    expect(message).toContain("Primero piensa qué partes y relaciones explican el pasaje");
  });
});

describe("systemPrompt", () => {
  it("comentar usa el bloque COMENTAR; apply y escribir el de ESCRIBIR", () => {
    expect(systemPrompt("comment", "")).toContain("Modo: COMENTAR.");
    expect(systemPrompt("comment", "")).not.toContain("Modo: ESCRIBIR.");
    expect(systemPrompt("write", "")).toContain("Modo: ESCRIBIR.");
    expect(systemPrompt("apply", "")).toContain("Modo: ESCRIBIR.");
  });

  it("agrega las instrucciones de la nota solo si no están vacías", () => {
    expect(systemPrompt("comment", "  ")).not.toContain("<instrucciones>");
    expect(systemPrompt("comment", "Tutéame.")).toContain("<instrucciones>\nTutéame.\n</instrucciones>");
  });

  it("el contexto heredado lleva su encabezado, va antes del modo y las instrucciones, y sin él el prompt no cambia", () => {
    const prompt = systemPrompt("comment", "Tutéame.", '<contexto origen="AGENTS.md">\nX\n</contexto>');
    const order = ["Contexto de la persona y de esta carpeta", '<contexto origen="AGENTS.md">', "Modo: COMENTAR.", "<instrucciones>"].map((n) => prompt.indexOf(n));
    expect(order.every((p) => p > -1)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    expect(systemPrompt("write", "", "")).toBe(systemPrompt("write", ""));
  });
});

describe("comportamiento", () => {
  const prompts = (["comment", "write", "apply"] as const).map((mode) => systemPrompt(mode, ""));

  it("ya no ordena preguntar antes de responder", () => {
    expect(cargarComportamiento().base).not.toContain("Pregunta antes de responder");
  });

  it("define los callouts Concepto y Por qué importa", () => {
    for (const prompt of prompts) {
      expect(prompt).toContain("**Concepto:**");
      expect(prompt).toContain("**Por qué importa:**");
    }
  });

  it("permite callar sin llamar herramientas ni escribir relleno", () => {
    for (const prompt of prompts) {
      expect(prompt).toContain("Callar es válido. Si no tienes nada que aporte, no llames herramientas y termina sin escribir nada.");
    }
  });

  it("el hueco {perfil} está en la base y queda vacío en el prompt armado", () => {
    expect(cargarComportamiento().base).toContain("{perfil}");
    for (const prompt of prompts) {
      expect(prompt).not.toContain("{perfil}");
      expect(prompt).not.toMatch(/\n{3,}/);
    }
  });
});

describe("actionMessage", () => {
  const content = "uno dos tres. Aquí hay contexto único: dos tres. fin";

  it("una selección que aparece una vez va sola", () => {
    const message = actionMessage(
      { action: "explain", path: "n.md", selection: { text: "fin", range: { from: content.length - 3, to: content.length } } },
      { content, comments: [] },
    );
    expect(message).toMatch(/^La persona quiere entender este pasaje\. .+\n\n<seleccion>\nfin\n<\/seleccion>$/);
  });

  it("una selección repetida lleva el contexto de la ocurrencia elegida", () => {
    const long = `${content}${"x".repeat(300)}`;
    const from = long.lastIndexOf("dos tres");
    const message = actionMessage(
      { action: "challenge", path: "n.md", selection: { text: "dos tres", range: { from, to: from + 8 } } },
      { content: long, comments: [] },
    );
    expect(message).toContain("<contexto>");
    expect(message).toContain("contexto único: dos tres");
  });
});

describe("instantáneas de los prompts (congeladas antes de mover los textos al ticket 027)", () => {
  const modes = ["comment", "write", "apply"] as const;
  it.each(modes.flatMap((mode) => [[mode, ""], [mode, "Tutéame."]] as const))(
    "systemPrompt(%s, instrucciones=%j)",
    (mode, instructions) => {
      expect(systemPrompt(mode, instructions)).toMatchSnapshot();
    },
  );

  const content = "uno dos tres. fin";
  const selection = { text: "fin", range: { from: content.length - 3, to: content.length } };
  const comment = {
    id: "c_01ARZ3NDEKTSV4RRFFQ69G5FAV",
    anchor: { exact: "dos tres", prefix: "uno ", suffix: ". fin" },
    author: "Maca",
    kind: "suggestion" as const,
    status: "open" as const,
    suggestion: "dos y tres",
    thread: [{ author: "Maca", body: "¿Qué quise decir?", at: "2026-01-01T00:00:00.000Z" }],
    createdAt: "2026-01-01T00:00:00.000Z",
  };
  const inputs: TurnInput[] = [
    { action: "review", path: "n.md" },
    { action: "explain", path: "n.md", selection },
    { action: "challenge", path: "n.md", selection },
    { action: "deepen", path: "n.md", selection },
    { action: "draw", path: "n.md", selection },
    { action: "ask", path: "n.md", question: "¿Y si no?", selection },
    { action: "chat", path: "n.md", message: "Hola" },
    { action: "think", path: "n.md", selection },
    { action: "think", path: "n.md" },
    { action: "think", path: "n.md", selection, hint: "cuestionar" },
    { action: "reply", path: "n.md", commentId: comment.id },
    { action: "apply", path: "n.md", commentId: comment.id },
  ];
  it.each(inputs.map((input) => [input.action, input] as const))("actionMessage(%s)", (_action, input) => {
    expect(actionMessage(input, { content, comments: [comment] })).toMatchSnapshot();
  });
});
