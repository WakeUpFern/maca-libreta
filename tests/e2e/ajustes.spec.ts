import { expect, test, type APIRequestContext, type Page } from "@playwright/test";

const SHOTS = process.env.MACA_SHOTS_DIR;
const TEXTO = "# Plan\n\nLa memoria vive en el hipocampo. Otra frase aquí.\n";
const INSTRUCCIONES = "Responde en tono breve.";

const creadas: string[] = [];

const editor = (page: Page) => page.getByRole("textbox", { name: "Texto de la nota" });
const dialogoAjustes = (page: Page) => page.getByRole("dialog", { name: "Ajustes de la nota" });

async function crearNota(request: APIRequestContext, path: string) {
  const respuesta = await request.post("/api/notes", { data: { path, content: TEXTO } });
  expect(respuesta.status()).toBe(201);
  creadas.push(path);
}

async function abrirNota(page: Page, path: string) {
  await page.goto(`/?nota=${encodeURIComponent(path)}`);
  await expect(editor(page)).toBeVisible();
}

async function abrirAjustes(page: Page) {
  await page.getByRole("button", { name: "Más" }).click();
  await page.getByRole("button", { name: "Ajustes", exact: true }).click();
  await expect(dialogoAjustes(page)).toBeVisible();
}

type Commit = { sha: string; message: string };

async function historial(request: APIRequestContext, path: string): Promise<Commit[]> {
  const respuesta = await request.get(`/api/history?path=${encodeURIComponent(path)}`);
  expect(respuesta.ok()).toBe(true);
  return ((await respuesta.json()) as { commits: Commit[] }).commits;
}

test.afterEach(async ({ request }) => {
  for (const path of creadas.splice(0)) {
    const respuesta = await request.delete(`/api/note?path=${encodeURIComponent(path)}`);
    expect(respuesta.status(), `borrar ${path}: ${await respuesta.text()}`).toBe(204);
  }
});

test("cambiar a modo escribir muestra el chat", async ({ page, request }) => {
  const path = "ajustes/modo.md";
  await crearNota(request, path);
  await abrirNota(page, path);
  await abrirAjustes(page);

  const dialogo = dialogoAjustes(page);
  await dialogo.getByLabel(/Escribir/).check();
  await dialogo.getByRole("button", { name: "Guardar ajustes" }).click();
  await expect(dialogo).toBeHidden();

  await page.getByRole("button", { name: "Abrir comentarios" }).click();
  await expect(page.getByRole("tab", { name: "Chat" })).toBeVisible();
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/ajustes-modo-escribir.png` });
});

test("cambiar las instrucciones crea un commit del usuario solo con settings.json", async ({ page, request }) => {
  const path = "ajustes/instrucciones.md";
  await crearNota(request, path);
  const antes = await historial(request, path);
  await abrirNota(page, path);
  await abrirAjustes(page);

  const dialogo = dialogoAjustes(page);
  await dialogo.getByLabel("Instrucciones para la IA").fill(INSTRUCCIONES);
  await dialogo.getByRole("button", { name: "Guardar ajustes" }).click();
  await expect(dialogo).toBeHidden();

  const despues = await historial(request, path);
  expect(despues.length).toBe(antes.length + 1);
  const commit = despues[0];
  expect(commit?.message).toBe(`docs: ajustes de ${path}`);

  const diff = await request.get(`/api/diff?path=${encodeURIComponent(path)}&sha=${commit?.sha ?? ""}`);
  expect(diff.ok()).toBe(true);
  const { files } = (await diff.json()) as { files: string[] };
  expect(files).toHaveLength(1);
  expect(files[0]).toMatch(/settings\.json$/);

  const nota = await request.get(`/api/note?path=${encodeURIComponent(path)}`);
  expect(((await nota.json()) as { settings: { instructions: string } }).settings.instructions).toBe(INSTRUCCIONES);
});

test("el contador muestra los tokens del último turno", async ({ page, request }) => {
  const path = "ajustes/tokens.md";
  await crearNota(request, path);
  const ajuste = await request.put(`/api/note/settings?path=${encodeURIComponent(path)}`, { data: { mode: "write" } });
  expect(ajuste.ok()).toBe(true);
  await abrirNota(page, path);

  await page.getByRole("button", { name: "Abrir comentarios" }).click();
  await page.getByRole("tab", { name: "Chat" }).click();
  await page.getByLabel("Mensaje para la IA").fill("Hola.");
  await page.getByLabel("Mensaje para la IA").press("Enter");

  const uso = page.getByTestId("uso-turno");
  await expect(uso).toContainText(/\d+ entrada/);
  await expect(uso).toContainText(/\d+ salida/);
});

test("en 1280 px el encabezado cabe en una fila", async ({ page, request }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const path = "ajustes/fila.md";
  await crearNota(request, path);
  await abrirNota(page, path);

  const revisar = await page.getByRole("button", { name: "Revisar la nota" }).boundingBox();
  const mas = await page.getByRole("button", { name: "Más" }).boundingBox();
  expect(revisar).not.toBeNull();
  expect(mas).not.toBeNull();
  expect(Math.abs((revisar?.y ?? 0) - (mas?.y ?? 0))).toBeLessThan(4);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/encabezado-1280.png` });
});

test("el diálogo de ajustes queda centrado", async ({ page, request }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const path = "ajustes/centrado.md";
  await crearNota(request, path);
  await abrirNota(page, path);
  await abrirAjustes(page);

  const dialogo = dialogoAjustes(page);
  await expect
    .poll(async () => {
      const caja = await dialogo.boundingBox();
      if (!caja) return Number.POSITIVE_INFINITY;
      return Math.max(Math.abs(caja.x + caja.width / 2 - 640), Math.abs(caja.y + caja.height / 2 - 400));
    })
    .toBeLessThan(2);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/ajustes-dialogo-1280.png` });
});
