import { expect, test, type APIRequestContext, type Page } from "@playwright/test";

const SHOTS = process.env.MACA_SHOTS_DIR;
const TEXTO = "# Plan\n\nLa memoria vive en el hipocampo. Otra frase aquí.\n";
const MARCA_IA = "(revisado por el modelo simulado)";

const creadas: string[] = [];

const editor = (page: Page) => page.getByRole("textbox", { name: "Texto de la nota" });
const dialogo = (page: Page) => page.getByRole("dialog", { name: /Historial de/ });
const abrirMenuMas = async (page: Page) => page.getByRole("button", { name: "Más" }).click();

async function crearNota(request: APIRequestContext, path: string) {
  const respuesta = await request.post("/api/notes", { data: { path, content: TEXTO } });
  expect(respuesta.status()).toBe(201);
  creadas.push(path);
  const ajuste = await request.put(`/api/note/settings?path=${encodeURIComponent(path)}`, {
    data: { mode: "write" },
  });
  expect(ajuste.ok()).toBe(true);
}

async function abrirNota(page: Page, path: string) {
  await page.goto(`/?nota=${encodeURIComponent(path)}`);
  await expect(editor(page)).toBeVisible();
}

test.afterEach(async ({ request }) => {
  for (const path of creadas.splice(0)) {
    const respuesta = await request.delete(`/api/note?path=${encodeURIComponent(path)}`);
    expect(respuesta.status(), `borrar ${path}: ${await respuesta.text()}`).toBe(204);
  }
});

test("un turno de IA aparece marcado en el historial y revertirlo deja la nota como antes", async ({ page, request }) => {
  const path = "hist/revertir.md";
  await crearNota(request, path);
  await abrirNota(page, path);

  await page.getByRole("button", { name: "Abrir comentarios" }).click();
  await page.getByRole("tab", { name: "Chat" }).click();
  await page.getByLabel("Mensaje para la IA").fill("Marca la primera frase como revisada.");
  await page.getByLabel("Mensaje para la IA").press("Enter");
  await expect(page.getByTestId("chat-conversacion")).toContainText("Trabajó 1 paso");
  await expect(editor(page)).toContainText(MARCA_IA);
  await expect(page.getByTestId("trabajando")).toHaveCount(0);

  await abrirMenuMas(page);
  await page.getByRole("button", { name: "Historial" }).click();
  const panel = dialogo(page);
  await expect(panel).toBeVisible();

  const commitIa = panel.locator("button[data-sha]").filter({ hasText: "IA" }).first();
  await expect(commitIa).toBeVisible();
  await commitIa.click();
  await expect(panel.getByRole("region", { name: "Cambio seleccionado" })).toContainText("ai(edit):");
  await expect(panel.getByLabel("Diff del cambio")).toContainText(MARCA_IA);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/historial-${page.viewportSize()?.width ?? 0}.png` });

  await panel.getByRole("button", { name: "Revertir este cambio" }).click();
  await expect(panel.locator("button[data-sha]").first()).toContainText("revert:");
  await panel.getByRole("button", { name: "Cerrar", exact: true }).click();
  await expect(panel).toBeHidden();

  await expect(editor(page)).not.toContainText(MARCA_IA);
  await expect(editor(page)).toContainText("La memoria vive en el hipocampo. Otra frase aquí.");
});

test("revertir un cambio de la IA sobre líneas que el usuario editó después muestra el conflicto y no toca la nota", async ({
  page,
  request,
}) => {
  const path = "hist/conflicto.md";
  const ruta = encodeURIComponent(path);
  await crearNota(request, path);
  await abrirNota(page, path);

  await page.getByRole("button", { name: "Abrir comentarios" }).click();
  await page.getByRole("tab", { name: "Chat" }).click();
  await page.getByLabel("Mensaje para la IA").fill("Marca la primera frase como revisada.");
  await page.getByLabel("Mensaje para la IA").press("Enter");
  await expect(editor(page)).toContainText(MARCA_IA);
  await expect(page.getByTestId("trabajando")).toHaveCount(0);

  const actual = (await (await request.get(`/api/note?path=${ruta}`)).json()) as { content: string; hash: string };
  const editado = actual.content.replace(`hipocampo. ${MARCA_IA}`, "hipocampo, según mi lectura.");
  expect(editado).not.toBe(actual.content);
  const guardado = await request.put(`/api/note?path=${ruta}`, { data: { content: editado, baseHash: actual.hash } });
  expect(guardado.ok(), await guardado.text()).toBe(true);

  await abrirMenuMas(page);
  await page.getByRole("button", { name: "Historial" }).click();
  const panel = dialogo(page);
  await panel.locator("button[data-sha]").filter({ hasText: "IA" }).first().click();
  await panel.getByRole("button", { name: "Revertir este cambio" }).click();

  const alerta = panel.getByRole("alert").filter({ hasText: "No pude revertir este cambio" });
  await expect(alerta).toBeVisible();
  await expect(alerta).toContainText(MARCA_IA);
  await expect(panel.locator("button[data-sha]").first()).not.toContainText("revert:");

  const despues = (await (await request.get(`/api/note?path=${ruta}`)).json()) as { content: string };
  expect(despues.content).toBe(editado);
});

test("en un teléfono el historial cabe en la pantalla y se apila", async ({ page, request }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const path = "hist/telefono.md";
  await crearNota(request, path);
  await abrirNota(page, path);
  await abrirMenuMas(page);
  await page.getByRole("button", { name: "Historial" }).click();
  const panel = dialogo(page);
  await expect(panel).toBeVisible();
  await expect(panel.locator("button[data-sha]").first()).toBeVisible();
  const caja = await panel.boundingBox();
  expect(caja?.x ?? -1).toBeGreaterThanOrEqual(0);
  expect((caja?.x ?? 0) + (caja?.width ?? 0)).toBeLessThanOrEqual(390);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/historial-390.png` });
});
