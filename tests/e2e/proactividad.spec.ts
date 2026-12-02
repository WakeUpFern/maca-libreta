import { expect, test, type APIRequestContext, type Page } from "@playwright/test";

const TEXTO = "# Plan\n\nLa memoria vive en el hipocampo. Otra frase aquí.\n";
const NUEVO = " Además, el sueño consolida lo aprendido durante el día anterior.";

const creadas: string[] = [];

const editor = (page: Page) => page.getByRole("textbox", { name: "Texto de la nota" });
const dialogoAjustes = (page: Page) => page.getByRole("dialog", { name: "Ajustes", exact: true });

async function crearNota(request: APIRequestContext, path: string) {
  const respuesta = await request.post("/api/notes", { data: { path, content: TEXTO } });
  expect(respuesta.status()).toBe(201);
  creadas.push(path);
}

async function abrirNota(page: Page, path: string) {
  await page.goto(`/?nota=${encodeURIComponent(path)}`);
  await expect(editor(page)).toBeVisible();
}

async function abrirPestanaProactiva(page: Page) {
  await page.getByRole("button", { name: "Ajustes de la app" }).click();
  await expect(dialogoAjustes(page)).toBeVisible();
  await dialogoAjustes(page).getByRole("tab", { name: "Maca proactiva" }).click();
}

async function esperarCommitDelAutosave(page: Page, request: APIRequestContext, path: string) {
  const total = async () => {
    const respuesta = await request.get(`/api/history?path=${encodeURIComponent(path)}`);
    return ((await respuesta.json()) as { commits: unknown[] }).commits.length;
  };
  const antes = await total();
  await editor(page).click();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.type(" Preparo la nota.");
  await expect(page.getByTestId("estado-guardado")).toHaveAttribute("data-estado", "guardado");
  await expect.poll(total, { timeout: 90_000, intervals: [1000] }).toBeGreaterThan(antes);
}

test.afterEach(async ({ request }) => {
  for (const path of creadas.splice(0)) {
    const respuesta = await request.delete(`/api/note?path=${encodeURIComponent(path)}`);
    expect(respuesta.status(), `borrar ${path}: ${await respuesta.text()}`).toBe(204);
  }
});

test("Ajustes: la proactividad viene apagada y elegir Jev avisa que los diffs salen a un servicio externo", async ({ page }) => {
  await page.goto("/");
  await abrirPestanaProactiva(page);
  const dialogo = dialogoAjustes(page);
  await expect(dialogo.getByLabel("Que Maca intervenga cuando guardo un cambio")).not.toBeChecked();
  await expect(dialogo.getByTestId("aviso-jev")).toHaveCount(0);

  await dialogo.getByLabel("Que Maca intervenga cuando guardo un cambio").check();
  await dialogo.getByLabel("Quién decide cuándo hablar").selectOption("jev");
  await expect(dialogo.getByTestId("aviso-jev")).toContainText("salen de tu computadora hacia ese servicio");
  await dialogo.getByLabel("Quién decide cuándo hablar").selectOption("laya");
  await expect(dialogo.getByTestId("aviso-jev")).toHaveCount(0);

  await expect(dialogo.getByTestId("aviso-router")).toHaveCount(0);
  await dialogo.getByRole("button", { name: "Cancelar" }).click();
});

test("con la proactividad apagada no aparece nada de Maca proactiva en la nota", async ({ page, request }) => {
  const path = "proactiva/apagada.md";
  await crearNota(request, path);
  await abrirNota(page, path);
  await page.getByRole("button", { name: "Abrir comentarios" }).click();
  await expect(page.getByTestId("lista-comentarios")).toBeVisible();
  await expect(page.getByTestId("por-que")).toHaveCount(0);
  await expect(page.getByTestId("maca-leyendo")).toHaveCount(0);
  await expect(page.getByText("Por iniciativa de Maca")).toHaveCount(0);
});

test("activada: Maca lee tras el autosave, comenta con su marca y «Esto no ayudó» lo resuelve", async ({ page, request }) => {
  test.setTimeout(240_000);
  const path = "proactiva/flujo.md";
  const original = await (await request.get("/api/config")).json();
  try {
    await crearNota(request, path);
    // Los cambios sin commit de otros tests salen juntos en un commit; que ese commit pase con la proactividad apagada.
    await abrirNota(page, path);
    await esperarCommitDelAutosave(page, request, path);
    await page.goto("/");
    await abrirPestanaProactiva(page);
    const dialogo = dialogoAjustes(page);
    await dialogo.getByLabel("Que Maca intervenga cuando guardo un cambio").check();
    await dialogo.getByLabel("Enfriamiento (minutos)").fill("0");
    await dialogo.getByRole("button", { name: "Guardar ajustes" }).click();
    await expect(dialogo).toBeHidden();
    const guardada = (await (await request.get("/api/config")).json()) as {
      buddy: { enabled: boolean; cooldownMinutes: number };
      router: { kind: string };
    };
    expect(guardada.buddy).toEqual({ enabled: true, cooldownMinutes: 0 });
    expect(guardada.router.kind).toBe("laya");

    await abrirNota(page, path);
    await page.getByRole("button", { name: "Abrir comentarios" }).click();
    await expect(page.getByTestId("por-que")).toBeVisible();

    await editor(page).click();
    await page.keyboard.press("ControlOrMeta+End");
    await page.keyboard.type(NUEVO);
    await expect(page.getByTestId("estado-guardado")).toHaveAttribute("data-estado", "guardado");

    await expect(page.getByTestId("maca-leyendo")).toContainText("Maca está leyendo…", { timeout: 90_000 });
    const comentario = page.getByTestId("comentario");
    await expect(comentario).toHaveCount(1, { timeout: 30_000 });
    await expect(comentario).toContainText("Por iniciativa de Maca");
    await expect(page.getByTestId("maca-leyendo")).toHaveCount(0, { timeout: 10_000 });

    const porQue = page.getByTestId("por-que");
    await porQue.getByText("¿Por qué?").click();
    await expect(porQue.getByRole("list", { name: "Últimas decisiones de Maca" })).toContainText("Intervino");

    await comentario.getByRole("button").first().click();
    await comentario.getByRole("button", { name: "Esto no ayudó" }).click();
    await expect(comentario).toHaveAttribute("data-estado", "resolved");

    const registro = (await (await request.get(`/api/buddy/decisions?path=${encodeURIComponent(path)}`)).json()) as {
      decisions: { outcome: string; intervene: boolean }[];
    };
    expect(registro.decisions[0]).toMatchObject({ intervene: true, outcome: "dismissed" });

    await page.reload();
    await expect(editor(page)).toBeVisible();
    await page.getByRole("button", { name: "Abrir comentarios" }).click();
    await page.getByText(/Resueltos \(1\)/).click();
    await expect(page.getByTestId("comentario")).toContainText("Por iniciativa de Maca");
  } finally {
    const restaurada = await request.put("/api/config", { data: original });
    expect(restaurada.ok()).toBe(true);
  }
});
