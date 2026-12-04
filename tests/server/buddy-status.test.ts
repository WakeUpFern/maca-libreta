import { describe, expect, it } from "vitest";
import { currentRouterKind, routerStatus } from "../../src/server/buddy-status";

const ok = (async () => new Response('{"status":"ok"}')) as typeof fetch;
const caido = (async () => {
  throw new Error("ECONNREFUSED");
}) as typeof fetch;
const error500 = (async () => new Response("", { status: 500 })) as typeof fetch;

describe("routerStatus", () => {
  it("sin MACA_ROUTER_URL no está configurado", async () => {
    expect(await routerStatus("laya", {}, ok)).toEqual({ configured: false, reachable: null });
  });

  it("Laya responde en /health, no responde o contesta con error", async () => {
    const env = { MACA_ROUTER_URL: "http://laya:8000/" };
    expect(await routerStatus("laya", env, ok)).toEqual({ configured: true, reachable: true });
    expect(await routerStatus("laya", env, caido)).toEqual({ configured: true, reachable: false });
    expect(await routerStatus("laya", env, error500)).toEqual({ configured: true, reachable: false });
  });

  it("Jev pide clave y no se sondea", async () => {
    expect(await routerStatus("jev", { MACA_ROUTER_URL: "https://jev" }, caido)).toEqual({ configured: false, reachable: null });
    expect(await routerStatus("jev", { MACA_ROUTER_URL: "https://jev", MACA_ROUTER_KEY: "k" }, caido)).toEqual({
      configured: true,
      reachable: null,
    });
  });

  it("el tipo por defecto sigue a la config y «off» cuenta como Laya", () => {
    expect(currentRouterKind({ router: { kind: "jev", maxModel: "sonnet", threshold: 0.6 } })).toBe("jev");
    expect(currentRouterKind({ router: { kind: "off", maxModel: "sonnet", threshold: 0.6 } })).toBe("laya");
  });
});
