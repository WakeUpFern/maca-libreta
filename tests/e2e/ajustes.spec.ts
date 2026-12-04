import { readFile } from "node:fs/promises";
import { join } from "node:path";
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

test("no hay control de modo ni de proactividad", async ({ page, request }) => {
  const path = "ajustes/sin-modo.md";
  await crearNota(request, path);
  await abrirNota(page, path);
  await abrirAjustes(page);

  const dialogo = dialogoAjustes(page);
  await expect(dialogo.getByLabel("Instrucciones para la IA")).toBeVisible();
  await expect(dialogo.getByRole("radio")).toHaveCount(0);
  await expect(dialogo.getByText("Modo de la IA")).toHaveCount(0);
  await dialogo.getByRole("button", { name: "Cancelar" }).click();

  await page.getByRole("button", { name: "Ajustes de la app" }).click();
  const app = page.getByRole("dialog", { name: "Ajustes", exact: true });
  await expect(app.getByRole("tab", { name: "Modelo" })).toBeVisible();
  await expect(app.getByRole("tab", { name: "Maca proactiva" })).toHaveCount(0);
  await app.getByRole("button", { name: "Cancelar" }).click();

  await page.getByRole("button", { name: "Abrir comentarios" }).click();
  await expect(page.getByRole("tab", { name: "Chat" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Revisar la nota" })).toHaveCount(0);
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

test("en 1280 px el encabezado cabe en una fila", async ({ page, request }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  const path = "ajustes/fila.md";
  await crearNota(request, path);
  await abrirNota(page, path);

  const revisar = await page.getByRole("tab", { name: "Editar" }).boundingBox();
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

const PROVEEDOR = {
  id: "nim-prueba",
  kind: "openai-compatible",
  baseURL: "https://integrate.api.nvidia.com/v1",
  apiKeyEnv: "NIM_PRUEBA_API_KEY",
  thinking: "chat-template",
} as const;
const MODELO = { provider: PROVEEDOR.id, model: "modelo-de-prueba" };
const CLAVE = `${MODELO.provider}/${MODELO.model}`;

type ConfigVault = { generation: Record<string, unknown>; defaultModel: { provider: string; model: string } };

async function leerConfig(): Promise<ConfigVault> {
  const dir = process.env.MACA_E2E_VAULT;
  if (!dir) throw new Error("MACA_E2E_VAULT no está definido: lo fija playwright.config.ts");
  return JSON.parse(await readFile(join(dir, ".notes-app", "config.json"), "utf8")) as ConfigVault;
}

/** Deja un proveedor con razonamiento por plantilla como modelo global y devuelve cómo restaurar la config. */
async function prepararConfig(request: APIRequestContext) {
  const original = await (await request.get("/api/config")).json();
  const nueva = {
    ...original,
    defaultModel: MODELO,
    providers: [...original.providers, PROVEEDOR],
    generation: {},
  };
  const respuesta = await request.put("/api/config", { data: nueva });
  expect(respuesta.ok(), await respuesta.text()).toBe(true);
  return async () => {
    const restaurada = await request.put("/api/config", { data: original });
    expect(restaurada.ok()).toBe(true);
  };
}

/** Deja a Ollama como modelo global (exista o no `claude` en el PATH) y devuelve cómo restaurar la config. */
async function prepararOllama(request: APIRequestContext) {
  const original = await (await request.get("/api/config")).json();
  const respuesta = await request.put("/api/config", { data: { ...original, defaultModel: { provider: "ollama", model: "qwen3" } } });
  expect(respuesta.ok(), await respuesta.text()).toBe(true);
  return async () => {
    const restaurada = await request.put("/api/config", { data: original });
    expect(restaurada.ok()).toBe(true);
  };
}

const dialogoApp = (page: Page) => page.getByRole("dialog", { name: "Ajustes", exact: true });

test("Ajustes de la app guarda esfuerzo Alto y temperatura 0.6 en config.json", async ({ page, request }) => {
  const restaurar = await prepararConfig(request);
  try {
    await page.goto("/");
    const entrada = page.getByRole("button", { name: "Ajustes de la app" });
    await entrada.click();
    const dialogo = dialogoApp(page);
    await expect(dialogo).toBeVisible();
    await dialogo.getByLabel("Alto", { exact: true }).check();
    await dialogo.getByRole("tab", { name: "Avanzado" }).click();
    await dialogo.getByLabel("Temperatura").fill("0.6");
    await dialogo.getByRole("button", { name: "Guardar ajustes" }).click();
    await expect(dialogo).toBeHidden();
    await expect(page.getByText(`Guardaste los ajustes de «${MODELO.model}».`)).toBeVisible();
    await expect(entrada).toBeFocused();

    const config = await leerConfig();
    expect(config.defaultModel).toEqual(MODELO);
    expect(config.generation[CLAVE]).toEqual({ temperature: 0.6, thinking: { enabled: true, budgetTokens: 16384 } });
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/ajustes-app-guardado.png` });
  } finally {
    await restaurar();
  }
});

test("con un modelo reasoning_effort el select lo sugiere, Bajo se guarda como 1024 y el modelo entra a la lista", async ({ page, request }) => {
  const original = await (await request.get("/api/config")).json();
  const nim = { id: "nim-effort", kind: "openai-compatible", baseURL: "https://integrate.api.nvidia.com/v1", apiKeyEnv: "NIM_EFFORT_API_KEY" };
  const modelo = "moonshotai/kimi-k3.1-pro";
  const respuesta = await request.put("/api/config", {
    data: { ...original, defaultModel: { provider: nim.id, model: "llama3" }, providers: [...original.providers, nim], generation: {} },
  });
  expect(respuesta.ok(), await respuesta.text()).toBe(true);
  try {
    await page.goto("/");
    await page.getByRole("button", { name: "Ajustes de la app" }).click();
    const dialogo = dialogoApp(page);
    await expect(dialogo).toBeVisible();
    const estilo = dialogo.getByLabel("Cómo pide razonamiento este modelo");
    await expect(estilo).toHaveValue("none");
    await expect(dialogo.getByLabel("Bajo", { exact: true })).toBeDisabled();

    await dialogo.getByRole("combobox", { name: "Modelo", exact: true }).fill(modelo);
    await expect(estilo).toHaveValue("reasoning-effort");
    await expect(dialogo.getByLabel("Personalizado", { exact: true })).toBeDisabled();
    await expect(dialogo.getByText("Este modelo recibe el esfuerzo como low, medium o high.")).toBeVisible();
    await dialogo.getByLabel("Bajo", { exact: true }).check();

    const guardado = page.waitForRequest((peticion) => peticion.url().endsWith("/api/config") && peticion.method() === "PUT");
    await dialogo.getByRole("button", { name: "Guardar ajustes" }).click();
    const cuerpo = (await guardado).postDataJSON() as {
      generation: Record<string, unknown>;
      providers: { id: string; models?: string[] }[];
    };
    expect(cuerpo.generation[`${nim.id}/${modelo}`]).toEqual({
      thinking: { enabled: true, budgetTokens: 1024 },
      thinkingStyle: "reasoning-effort",
    });
    expect(cuerpo.providers.find((candidato) => candidato.id === nim.id)?.models).toContain(modelo);
    await expect(dialogo).toBeHidden();
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/ajustes-app-reasoning-effort.png` });
  } finally {
    const restaurada = await request.put("/api/config", { data: original });
    expect(restaurada.ok()).toBe(true);
  }
});

test("un presupuesto personalizado mayor que el máximo muestra el error y no guarda", async ({ page, request }) => {
  const restaurar = await prepararConfig(request);
  try {
    await page.goto("/");
    await page.getByRole("button", { name: "Ajustes de la app" }).click();
    const dialogo = dialogoApp(page);
    await dialogo.getByLabel("Personalizado", { exact: true }).check();
    await dialogo.getByLabel("Presupuesto de razonamiento (tokens)").fill("5000");
    await dialogo.getByRole("tab", { name: "Avanzado" }).click();
    await dialogo.getByLabel("Máximo de tokens de salida").fill("2000");
    await dialogo.getByRole("button", { name: "Guardar ajustes" }).click();

    await expect(dialogo.getByText("El presupuesto no puede pasar del máximo de tokens de salida. Súbelo o baja el presupuesto.")).toBeVisible();
    await expect(dialogo).toBeVisible();
    expect((await leerConfig()).generation[CLAVE]).toBeUndefined();
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/ajustes-app-error.png` });
  } finally {
    await restaurar();
  }
});

test("con Ollama el esfuerzo queda deshabilitado y el diálogo se cierra con Escape devolviendo el foco", async ({ page, request }) => {
  const restaurar = await prepararOllama(request);
  try {
    await page.goto("/");
    const entrada = page.getByRole("button", { name: "Ajustes de la app" });
    await entrada.focus();
    await page.keyboard.press("Enter");
    const dialogo = dialogoApp(page);
    await expect(dialogo).toBeVisible();
    await expect(dialogo.getByLabel("Alto", { exact: true })).toBeDisabled();
    await expect(dialogo.getByText("Ollama no admite razonamiento configurable todavía")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialogo).toBeHidden();
    await expect(entrada).toBeFocused();
  } finally {
    await restaurar();
  }
});

for (const ancho of [390, 1024, 1280]) {
  test(`el diálogo de Ajustes cabe y se abre con teclado a ${ancho} px`, async ({ page }) => {
    await page.setViewportSize({ width: ancho, height: 800 });
    await page.goto("/");
    await page.getByRole("button", { name: "Ajustes de la app" }).focus();
    await page.keyboard.press("Enter");
    const dialogo = dialogoApp(page);
    await expect(dialogo).toBeVisible();
    const caja = await dialogo.boundingBox();
    expect(caja).not.toBeNull();
    expect(caja?.x ?? -1).toBeGreaterThanOrEqual(0);
    expect((caja?.x ?? 0) + (caja?.width ?? 0)).toBeLessThanOrEqual(ancho);
    await dialogo.getByRole("tab", { name: "Avanzado" }).focus();
    await page.keyboard.press("ArrowLeft");
    await expect(dialogo.getByRole("tab", { name: "Modelo" })).toHaveAttribute("aria-selected", "true");
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/ajustes-app-${ancho}.png` });
  });
}

test("reasoning.delta muestra «Estoy pensando» y el texto al desplegar", async ({ page, request }) => {
  const path = "ajustes/razonamiento.md";
  await crearNota(request, path);
  await page.addInitScript(() => {
    const original = window.fetch.bind(window);
    window.fetch = (entrada, init) => {
      const url = typeof entrada === "string" ? entrada : entrada instanceof Request ? entrada.url : entrada.href;
      if (!url.includes("/api/turn")) return original(entrada, init);
      const codificador = new TextEncoder();
      const marco = (tipo: string, datos: object) =>
        codificador.encode(`event: ${tipo}\ndata: ${JSON.stringify({ type: tipo, turnId: "t1", ...datos })}\n\n`);
      const cuerpo = new ReadableStream<Uint8Array>({
        start(control) {
          control.enqueue(marco("turn.start", { action: "ask", model: { provider: "ai", model: "test" }, mode: "write" }));
          control.enqueue(marco("reasoning.delta", { text: "Primero leo " }));
          control.enqueue(marco("reasoning.delta", { text: "la nota con calma." }));
          (window as unknown as { cerrarTurno: () => void }).cerrarTurno = () => {
            control.enqueue(marco("turn.end", { status: "ok" }));
            control.close();
          };
        },
      });
      return Promise.resolve(new Response(cuerpo, { headers: { "content-type": "text/event-stream" } }));
    };
  });
  await abrirNota(page, path);
  await page.getByRole("button", { name: "Abrir comentarios" }).click();
  await page.getByLabel("Pídele a Maca").fill("Piensa conmigo.");
  await page.getByLabel("Pídele a Maca").press("Enter");

  const estado = page.getByTestId("trabajando");
  await expect(estado).toContainText("Estoy pensando");
  const boton = page.getByRole("button", { name: "Ver razonamiento" });
  await expect(boton).toHaveAttribute("aria-expanded", "false");
  await boton.click();
  await expect(page.getByTestId("razonamiento")).toHaveText("Primero leo la nota con calma.");
  await expect(page.getByRole("button", { name: "Ocultar razonamiento" })).toHaveAttribute("aria-expanded", "true");
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/razonamiento-visible.png` });

  await page.evaluate(() => (window as unknown as { cerrarTurno: () => void }).cerrarTurno());
  await expect(page.getByTestId("razonamiento")).toHaveCount(0);
});

test("el tope de modelo está en Sonnet por defecto y al subirlo a Opus avisa y guarda router.maxModel", async ({ page, request }) => {
  const restaurar = await prepararOllama(request);
  try {
    await page.goto("/");
    await page.getByRole("button", { name: "Ajustes de la app" }).click();
    const dialogo = dialogoApp(page);
    await expect(dialogo).toBeVisible();

    const tope = dialogo.getByRole("slider", { name: "Modelo más inteligente que Maca puede usar sola" });
    await expect(tope).toHaveAttribute("aria-valuetext", "Sonnet");
    await expect(dialogo.getByText("Opus gasta mucha más cuota")).toHaveCount(0);

    await tope.focus();
    await page.keyboard.press("ArrowRight");
    await expect(tope).toHaveAttribute("aria-valuetext", "Opus");
    await expect(
      dialogo.getByText("Opus gasta mucha más cuota de tu suscripción. Maca solo lo usará cuando la tarea de verdad lo amerite."),
    ).toBeVisible();
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/tope-opus.png` });

    await dialogo.getByRole("button", { name: "Guardar ajustes" }).click();
    await expect(dialogo).toBeHidden();
    const dir = process.env.MACA_E2E_VAULT ?? "";
    const config = JSON.parse(await readFile(join(dir, ".notes-app", "config.json"), "utf8")) as { router: { maxModel: string } };
    expect(config.router.maxModel).toBe("opus");
  } finally {
    await restaurar();
  }
});
