import { describe, expect, it } from "vitest";
import { actionMessage, systemPrompt } from "../../../src/core/agent/prompts";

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
});

describe("actionMessage", () => {
  const content = "uno dos tres. Aquí hay contexto único: dos tres. fin";

  it("una selección que aparece una vez va sola", () => {
    const message = actionMessage(
      { action: "explain", path: "n.md", selection: { text: "fin", range: { from: content.length - 3, to: content.length } } },
      { content, comments: [] },
    );
    expect(message).toBe("Explica este pasaje:\n\n<seleccion>\nfin\n</seleccion>");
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
