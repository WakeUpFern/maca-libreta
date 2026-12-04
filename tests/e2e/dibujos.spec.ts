import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";

const SHOTS = process.env.MACA_SHOTS_DIR;
const TEXTO = "# Plan\n\nLa memoria vive en el hipocampo. Otra frase aquí.\n\nSegundo párrafo que sigue.\n";
const EXACTO = "La memoria vive en el hipocampo.";
const ID_DIBUJO = "d_01HZ0000000000000000000001";
const ID_COMENTARIO = "c_01HZ0000000000000000000001";

const creadas: string[] = [];

const editor = (page: Page) => page.getByRole("textbox", { name: "Texto de la nota" });

function vault(): string {
  const dir = process.env.MACA_E2E_VAULT;
  if (!dir) throw new Error("MACA_E2E_VAULT no está definido: lo fija playwright.config.ts");
  return dir;
}

async function crearNota(request: APIRequestContext, path: string) {
  const respuesta = await request.post("/api/notes", { data: { path, content: TEXTO } });
  expect(respuesta.status()).toBe(201);
  creadas.push(path);
}

async function escribirMeta(path: string, archivo: string, contenido: string) {
  const ruta = join(vault(), `${path}.meta`, archivo);
  await mkdir(dirname(ruta), { recursive: true });
  await writeFile(ruta, contenido);
}

async function abrirNota(page: Page, request: APIRequestContext, path: string) {
  await crearNota(request, path);
  await page.goto(`/?nota=${encodeURIComponent(path)}`);
  await expect(editor(page)).toBeVisible();
}

async function pedirDibujo(page: Page) {
  const menu = page.getByRole("toolbar", { name: "Acciones sobre el texto seleccionado" });
  await menu.getByLabel("Pídele a Maca").fill("Dibuja esta idea.");
  await menu.getByRole("button", { name: "Enviar" }).click();
}

async function seleccionarPrimeraFrase(page: Page) {
  await editor(page).click();
  await page.keyboard.press("ControlOrMeta+Home");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Shift+End");
}

test.afterEach(async ({ request }) => {
  for (const path of creadas.splice(0)) {
    const respuesta = await request.delete(`/api/note?path=${encodeURIComponent(path)}`);
    expect(respuesta.status(), `borrar ${path}: ${await respuesta.text()}`).toBe(204);
  }
});

test("AC8: Dibujar muestra un lienzo HTML aislado bajo su párrafo y su script corre dentro del iframe", async ({ page, request }) => {
  await abrirNota(page, request, "dib/ac8.md");
  await seleccionarPrimeraFrase(page);
  await expect(page.getByRole("toolbar", { name: "Acciones sobre el texto seleccionado" })).toBeVisible();
  await pedirDibujo(page);

  const dibujo = page.getByTestId("dibujo");
  await expect(dibujo).toBeVisible();
  await expect(dibujo).toContainText("Lienzo de prueba");

  const marco = dibujo.locator("iframe");
  await expect(marco).toHaveAttribute("sandbox", "allow-scripts");
  const srcdoc = (await marco.getAttribute("srcdoc")) ?? "";
  expect(srcdoc).toContain(
    `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src data: blob:">`,
  );
  expect(srcdoc.indexOf("Content-Security-Policy")).toBeLessThan(srcdoc.indexOf("fetch("));

  const estado = page.frameLocator("iframe.dibujo-html").locator("#estado");
  await expect(estado).toContainText("script corrió");
  await expect(estado).toContainText("fetch:bloqueado");
  await expect(estado).toContainText("parent:bloqueado");
  await expect(estado).toContainText("cookie:bloqueado");
  await expect(estado).not.toContainText("abierto");

  await expect.poll(async () => marco.evaluate((el) => el.getBoundingClientRect().height)).not.toBe(160);

  const bajoElParrafo = await page.evaluate(() => {
    const figura = document.querySelector(".dibujo");
    const lineas = [...document.querySelectorAll(".cm-line")];
    const frase = lineas.find((l) => l.textContent?.includes("hipocampo"));
    const segundo = lineas.find((l) => l.textContent?.includes("Segundo párrafo"));
    if (!figura || !frase || !segundo) return false;
    const y = figura.getBoundingClientRect().top;
    return y >= frase.getBoundingClientRect().bottom && y <= segundo.getBoundingClientRect().top;
  });
  expect(bajoElParrafo).toBe(true);

  await expect(page.getByTestId("trabajando")).toHaveCount(0);
  await expect(page.getByTestId("estado-guardado")).toHaveAttribute("data-estado", "guardado");
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/lienzo-${page.viewportSize()?.width ?? 0}.png` });

  await page.reload();
  await expect(page.getByTestId("dibujo")).toBeVisible();
  await expect(page.frameLocator("iframe.dibujo-html").locator("#estado")).toContainText("script corrió");
});

test("un mensaje de altura que no viene del iframe se ignora", async ({ page, request }) => {
  await abrirNota(page, request, "dib/altura.md");
  await seleccionarPrimeraFrase(page);
  await pedirDibujo(page);
  const marco = page.getByTestId("dibujo").locator("iframe");
  await expect(page.frameLocator("iframe.dibujo-html").locator("#estado")).toContainText("script corrió");
  await expect.poll(async () => marco.evaluate((el) => el.getBoundingClientRect().height)).not.toBe(160);
  const antes = await marco.evaluate((el) => el.getBoundingClientRect().height);

  await page.evaluate(() => window.postMessage({ type: "maca:altura", alto: 3000 }, "*"));
  await page.waitForTimeout(300);

  expect(await marco.evaluate((el) => el.getBoundingClientRect().height)).toBe(antes);
});

test("un lienzo sin lugar queda en Dibujos sin lugar", async ({ page, request }) => {
  await abrirNota(page, request, "dib/huerfano.md");
  await seleccionarPrimeraFrase(page);
  await pedirDibujo(page);
  await expect(page.getByTestId("dibujo")).toBeVisible();
  await expect(page.getByTestId("trabajando")).toHaveCount(0);
  await expect(page.getByTestId("estado-guardado")).toHaveAttribute("data-estado", "guardado");

  await editor(page).click();
  await page.keyboard.press("ControlOrMeta+A");
  await page.keyboard.press("Backspace");
  await expect(page.getByTestId("estado-guardado")).toHaveAttribute("data-estado", "guardado");
  await page.reload();

  const seccion = page.getByRole("region", { name: "Dibujos sin lugar" });
  await expect(seccion).toBeVisible();
  await expect(seccion.getByTestId("dibujo")).toBeVisible();
  await expect(seccion.frameLocator("iframe.dibujo-html").locator("#estado")).toContainText("script corrió");
});

test("un drawings.json viejo con SVG se sigue mostrando", async ({ page, request }) => {
  const path = "dib/viejo.md";
  await crearNota(request, path);
  const ahora = new Date().toISOString();
  await escribirMeta(
    path,
    "drawings.json",
    JSON.stringify({
      version: 1,
      drawings: [
        {
          id: ID_DIBUJO,
          anchor: { exact: EXACTO, prefix: "# Plan\n\n", suffix: " Otra frase aquí.\n\n" },
          title: "Boceto viejo",
          author: "ai",
          file: `drawings/${ID_DIBUJO}.svg`,
          createdAt: ahora,
        },
      ],
    }),
  );
  await escribirMeta(
    path,
    `drawings/${ID_DIBUJO}.svg`,
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 120"><path d="M20 80 C 160 10, 320 110, 620 40" stroke="currentColor" fill="none"/><circle cx="320" cy="60" r="24" stroke="currentColor" fill="none"/></svg>',
  );
  await page.goto(`/?nota=${encodeURIComponent(path)}`);

  const dibujo = page.getByTestId("dibujo");
  await expect(dibujo).toBeVisible();
  await expect(dibujo).toContainText("Boceto viejo");
  await expect(dibujo.locator("path")).toHaveCount(1);
  await expect(dibujo.locator("circle")).toHaveCount(1);
  await expect(dibujo.locator("iframe")).toHaveCount(0);
});

test("un lienzo markdown se muestra sanitizado", async ({ page, request }) => {
  const path = "dib/md.md";
  await crearNota(request, path);
  const ahora = new Date().toISOString();
  await escribirMeta(
    path,
    "drawings.json",
    JSON.stringify({
      version: 1,
      drawings: [
        {
          id: ID_DIBUJO,
          anchor: { exact: EXACTO, prefix: "# Plan\n\n", suffix: " Otra frase aquí.\n\n" },
          title: "Notas en markdown",
          author: "ai",
          format: "md",
          file: `drawings/${ID_DIBUJO}.md`,
          createdAt: ahora,
        },
      ],
    }),
  );
  await escribirMeta(path, `drawings/${ID_DIBUJO}.md`, "# Resumen\n\n**clave** y <script>window.__roto = true</script><u>subrayado</u>");
  await page.goto(`/?nota=${encodeURIComponent(path)}`);

  const dibujo = page.getByTestId("dibujo");
  await expect(dibujo.locator("h1")).toHaveText("Resumen");
  await expect(dibujo.locator("strong")).toHaveText("clave");
  await expect(dibujo.locator("u")).toHaveText("subrayado");
  await expect(dibujo.locator("script")).toHaveCount(0);
  expect(await page.evaluate(() => (window as unknown as { __roto?: boolean }).__roto)).toBeUndefined();
});

test("un comentario con **negrita** se ve en negrita", async ({ page, request }) => {
  const path = "dib/negrita.md";
  await crearNota(request, path);
  const ahora = new Date().toISOString();
  await escribirMeta(
    path,
    "comments.json",
    JSON.stringify({
      version: 1,
      comments: [
        {
          id: ID_COMENTARIO,
          anchor: { exact: EXACTO, prefix: "# Plan\n\n", suffix: " Otra frase aquí.\n\n" },
          author: "ai",
          kind: "explanation",
          status: "open",
          thread: [{ author: "ai", body: "**Concepto:** el hipocampo consolida recuerdos.", at: ahora }],
          createdAt: ahora,
        },
      ],
    }),
  );
  await page.goto(`/?nota=${encodeURIComponent(path)}`);
  await expect(editor(page)).toBeVisible();
  if (!(await page.getByRole("complementary", { name: "Comentarios" }).isVisible())) {
    await page.getByRole("button", { name: "Abrir comentarios" }).click();
  }
  await page.locator(".cm-comentario").click();
  const hilo = page.getByTestId("hilo");
  await expect(hilo.locator("strong")).toHaveText("Concepto:");
  await expect(hilo).not.toContainText("**");
});
