import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";

const SHOTS = process.env.MACA_SHOTS_DIR;
const TEXTO = "# Plan\n\nLa memoria vive en el hipocampo. Otra frase aquí.\n";
const EXACTO = "La memoria vive en el hipocampo.";
const ID = "c_01HZ0000000000000000000001";
const ID_B = "c_01HZ0000000000000000000002";

const creadas: string[] = [];

type Sembrado = { kind?: "question" | "challenge" | "explanation" | "suggestion"; suggestion?: string };

function vault(): string {
  const dir = process.env.MACA_E2E_VAULT;
  if (!dir) throw new Error("MACA_E2E_VAULT no está definido: lo fija playwright.config.ts");
  return dir;
}

/** Crea la nota por la API y siembra su comments.json directo en el vault. */
async function sembrar(request: APIRequestContext, path: string, content = TEXTO, comentario: Sembrado = {}) {
  const respuesta = await request.post("/api/notes", { data: { path, content } });
  expect(respuesta.status()).toBe(201);
  creadas.push(path);
  const archivo = join(vault(), `${path}.meta`, "comments.json");
  await mkdir(dirname(archivo), { recursive: true });
  const ahora = new Date().toISOString();
  await writeFile(
    archivo,
    JSON.stringify({
      version: 1,
      comments: [
        {
          id: ID,
          anchor: { exact: EXACTO, prefix: "# Plan\n\n", suffix: " Otra frase aquí.\n" },
          author: "ai",
          kind: comentario.kind ?? "question",
          status: "open",
          ...(comentario.suggestion ? { suggestion: comentario.suggestion } : {}),
          thread: [{ author: "ai", body: "¿Por qué el hipocampo y no otra región?", at: ahora }],
          createdAt: ahora,
        },
      ],
    }),
  );
}

/** Crea la nota por la API y siembra dos comentarios abiertos en su comments.json. */
async function sembrarDos(request: APIRequestContext, path: string) {
  const respuesta = await request.post("/api/notes", { data: { path, content: TEXTO } });
  expect(respuesta.status()).toBe(201);
  creadas.push(path);
  const archivo = join(vault(), `${path}.meta`, "comments.json");
  await mkdir(dirname(archivo), { recursive: true });
  const ahora = new Date().toISOString();
  const comentario = (id: string, exact: string, prefix: string, suffix: string) => ({
    id,
    anchor: { exact, prefix, suffix },
    author: "ai",
    kind: "question",
    status: "open",
    thread: [{ author: "ai", body: `¿Por qué «${exact}»?`, at: ahora }],
    createdAt: ahora,
  });
  await writeFile(
    archivo,
    JSON.stringify({
      version: 1,
      comments: [
        comentario(ID, EXACTO, "# Plan\n\n", " Otra frase aquí.\n"),
        comentario(ID_B, "Otra frase aquí.", "hipocampo. ", "\n"),
      ],
    }),
  );
}

async function abrir(page: Page, path: string) {
  await page.goto(`/?nota=${encodeURIComponent(path)}`);
  await expect(page.getByRole("textbox", { name: "Texto de la nota" })).toBeVisible();
}

async function abrirPanel(page: Page) {
  if (await page.getByRole("complementary", { name: "Comentarios" }).isVisible()) return;
  await page.getByRole("button", { name: "Abrir comentarios" }).click();
  await expect(page.getByRole("complementary", { name: "Comentarios" })).toBeVisible();
}

async function esperarGuardado(page: Page) {
  await expect(page.getByTestId("estado-guardado")).toHaveAttribute("data-estado", "guardado");
}

async function esperarTurno(page: Page) {
  await expect(page.getByRole("button", { name: "Revisar la nota" })).toBeEnabled();
  await expect(page.getByTestId("trabajando")).toHaveCount(0);
}

const editor = (page: Page) => page.getByRole("textbox", { name: "Texto de la nota" });

test.afterEach(async ({ request }) => {
  for (const path of creadas.splice(0)) {
    const respuesta = await request.delete(`/api/note?path=${encodeURIComponent(path)}`);
    expect(respuesta.status(), `borrar ${path}: ${await respuesta.text()}`).toBe(204);
  }
});

test("AC3: el subrayado contiene exactamente el texto citado y el clic abre el hilo", async ({ page, request }) => {
  await sembrar(request, "com/ac3.md");
  await abrir(page, "com/ac3.md");

  await expect(page.locator(".cm-comentario")).toHaveText(EXACTO);
  await expect(page.getByTestId("hilo")).toHaveCount(0);

  await page.locator(".cm-comentario").click();
  const hilo = page.getByTestId("hilo");
  await expect(hilo).toBeVisible();
  await expect(hilo).toContainText("¿Por qué el hipocampo y no otra región?");
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/hilo-${page.viewportSize()?.width ?? 0}.png` });
});

test("AC4: editar una palabra dentro del texto comentado conserva el subrayado y borrar todo lo deja sin lugar", async ({
  page,
  request,
}) => {
  await sembrar(request, "com/ac4.md");
  await abrir(page, "com/ac4.md");
  await abrirPanel(page);
  await expect(page.locator(".cm-comentario")).toHaveText(EXACTO);

  await editor(page).click();
  await page.keyboard.press("ControlOrMeta+Home");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  for (let i = 0; i < 3; i++) await page.keyboard.press("ArrowRight");
  for (let i = 0; i < 7; i++) await page.keyboard.press("Shift+ArrowRight");
  await page.keyboard.type("mente");
  await esperarGuardado(page);

  await expect(page.locator(".cm-comentario")).toHaveText("La mente vive en el hipocampo.");
  await page.reload();
  await expect(page.locator(".cm-comentario")).toHaveText("La mente vive en el hipocampo.");
  await abrirPanel(page);
  await expect(page.getByRole("heading", { name: "Sin lugar en la nota" })).toHaveCount(0);

  await editor(page).click();
  await page.keyboard.press("ControlOrMeta+A");
  await page.keyboard.press("Backspace");
  await esperarGuardado(page);

  await expect(page.locator(".cm-comentario")).toHaveCount(0);
  const seccion = page.getByRole("region", { name: "Sin lugar en la nota" });
  await expect(seccion).toBeVisible();
  await expect(seccion.getByTestId("comentario")).toContainText("hipocampo");
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/huerfano-${page.viewportSize()?.width ?? 0}.png` });
});

test("responder, responder a la IA, resolver y reabrir", async ({ page, request }) => {
  await sembrar(request, "com/hilo.md");
  await abrir(page, "com/hilo.md");
  await page.locator(".cm-comentario").click();
  const hilo = page.getByTestId("hilo");

  await hilo.getByLabel("Tu respuesta").fill("Porque lo leí en un artículo.");
  await hilo.getByRole("button", { name: "Responder", exact: true }).click();
  await expect(hilo).toContainText("Porque lo leí en un artículo.");

  await hilo.getByLabel("Tu respuesta").fill("¿Y si no es cierto?");
  await hilo.getByRole("button", { name: "Responder y pedir a la IA" }).click();
  await expect(hilo).toContainText("Respuesta de prueba del modelo simulado.");
  await expect(hilo).toContainText("¿Y si no es cierto?");
  await esperarTurno(page);

  await hilo.getByRole("button", { name: "Resolver" }).click();
  await expect(page.locator(".cm-comentario")).toHaveCount(0);
  // La interfaz resuelve de forma optimista; el servidor rechaza con turn_in_progress un reabrir
  // que llegue mientras el commit de resolver sigue en curso. El aviso marca que ya terminó.
  await expect(page.getByRole("status").filter({ hasText: "Resolviste el comentario." })).toBeVisible();
  const resueltos = page.getByText("Resueltos (1)");
  await expect(resueltos).toBeVisible();
  await resueltos.click();
  await page.getByRole("button", { name: "Reabrir" }).click();
  await expect(page.locator(".cm-comentario")).toHaveText(EXACTO);
  await expect(page.getByRole("status").filter({ hasText: "Reabriste el comentario." })).toBeVisible();
});

test("resolver dos comentarios seguidos sin esperar: ambos quedan resueltos y no aparece error", async ({
  page,
  request,
}) => {
  await sembrarDos(request, "com/carrera.md");
  await abrir(page, "com/carrera.md");
  await abrirPanel(page);
  await expect(page.getByTestId("comentario")).toHaveCount(2);

  await page.locator(".cm-comentario", { hasText: EXACTO }).click();
  await page.getByTestId("hilo").getByRole("button", { name: "Resolver", exact: true }).click();
  await page.locator(".cm-comentario", { hasText: "Otra frase aquí." }).click();
  await page.getByTestId("hilo").getByRole("button", { name: "Resolver", exact: true }).click();

  // El aviso de carga de cada botón desaparece cuando el servidor responde: esperarlo deja el commit terminado antes de limpiar.
  await expect(page.locator("[aria-busy='true']")).toHaveCount(0);
  const archivo = join(vault(), "com/carrera.md.meta", "comments.json");
  await expect
    .poll(async () => {
      const datos = JSON.parse(await readFile(archivo, "utf8")) as { comments: { status: string }[] };
      return datos.comments.map((c) => c.status);
    })
    .toEqual(["resolved", "resolved"]);
  await expect(page.getByText("Resueltos (2)")).toBeVisible();
  await expect(page.getByText(/No pude cambiar el comentario/)).toHaveCount(0);
});

test("Aplicar en una sugerencia cambia el texto de la nota", async ({ page, request }) => {
  await sembrar(request, "com/aplicar.md", TEXTO, {
    kind: "suggestion",
    suggestion: "La memoria vive en el cerebro.",
  });
  await abrir(page, "com/aplicar.md");
  await page.locator(".cm-comentario").click();
  await page.getByTestId("hilo").getByRole("button", { name: "Aplicar" }).click();
  await expect(editor(page)).toContainText("La memoria vive en el cerebro.");
  await expect(page.getByTestId("hilo")).toContainText("Aplicado por el modelo simulado.");
  await esperarTurno(page);
});

test("Revisar la nota y las acciones sobre una selección crean comentarios en vivo", async ({ page, request }) => {
  const respuesta = await request.post("/api/notes", { data: { path: "com/accion.md", content: TEXTO } });
  expect(respuesta.status()).toBe(201);
  creadas.push("com/accion.md");
  await abrir(page, "com/accion.md");
  await abrirPanel(page);
  await expect(page.getByText("Aún no hay comentarios")).toBeVisible();

  await page.getByRole("button", { name: "Revisar la nota" }).click();
  const tarjetas = page.getByTestId("comentario");
  await expect(tarjetas).toHaveCount(1);
  await expect(page.locator(".cm-comentario")).toHaveText(EXACTO);
  await esperarTurno(page);

  await editor(page).click();
  await page.keyboard.press("ControlOrMeta+Home");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Shift+End");
  const menu = page.getByRole("toolbar", { name: "Acciones sobre el texto seleccionado" });
  await expect(menu).toBeVisible();
  for (const nombre of ["Explicar", "Cuestionar", "Profundizar", "Dibujar", "Preguntar"]) {
    await expect(menu.getByRole("button", { name: nombre })).toBeVisible();
  }
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/menu-${page.viewportSize()?.width ?? 0}.png` });

  await menu.getByRole("button", { name: "Explicar" }).click();
  await expect(page.getByTestId("comentario").filter({ hasText: "Explicación" })).toHaveCount(1);

  await page.getByRole("button", { name: "Dibujar" }).click();
  await expect
    .poll(async () => {
      const nota = await request.get(`/api/note?path=${encodeURIComponent("com/accion.md")}`);
      return ((await nota.json()) as { drawings: unknown[] }).drawings.length;
    })
    .toBe(1);
  await esperarTurno(page);

  await editor(page).click();
  await page.keyboard.press("ControlOrMeta+Home");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Shift+End");
  await page.getByRole("button", { name: "Preguntar" }).click();
  await page.getByLabel("Tu pregunta sobre el pasaje").fill("¿Hay evidencia de esto?");
  await page.getByRole("button", { name: "Preguntar" }).last().click();
  await expect(page.getByTestId("comentario").filter({ hasText: "Pregunta" })).toHaveCount(2);
  await esperarTurno(page);
});

test("el chat solo aparece en modo escribir y edita la nota", async ({ page, request }) => {
  const respuesta = await request.post("/api/notes", { data: { path: "com/chat.md", content: TEXTO } });
  expect(respuesta.status()).toBe(201);
  creadas.push("com/chat.md");

  await abrir(page, "com/chat.md");
  await abrirPanel(page);
  await expect(page.getByRole("tab", { name: "Chat" })).toHaveCount(0);

  const ajuste = await request.put(`/api/note/settings?path=${encodeURIComponent("com/chat.md")}`, {
    data: { mode: "write" },
  });
  expect(ajuste.ok()).toBe(true);
  await abrir(page, "com/chat.md");
  await abrirPanel(page);
  await page.getByRole("tab", { name: "Chat" }).click();

  await page.getByLabel("Mensaje para la IA").fill("Marca la primera frase como revisada.");
  await page.getByLabel("Mensaje para la IA").press("Enter");
  await expect(page.getByTestId("chat-conversacion")).toContainText("Marca la primera frase como revisada.");
  await expect(page.getByTestId("chat-conversacion")).toContainText("Trabajó 1 paso");
  await expect(editor(page)).toContainText("(revisado por el modelo simulado)");
  await esperarTurno(page);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/chat-${page.viewportSize()?.width ?? 0}.png` });
});

test("capturas a 390, 1024, 1280 y 1440 px", async ({ page, request }) => {
  test.skip(!SHOTS, "solo se corre con MACA_SHOTS_DIR");
  await sembrar(request, "com/capturas.md");
  for (const ancho of [390, 1024, 1280, 1440]) {
    await page.setViewportSize({ width: ancho, height: 800 });
    await abrir(page, "com/capturas.md");
    await page.locator(".cm-comentario").click();
    await expect(page.getByTestId("hilo")).toBeVisible();
    await page.screenshot({ path: `${SHOTS}/panel-${ancho}.png` });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  }
});
