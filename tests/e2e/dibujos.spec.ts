import { expect, test, type Page } from "@playwright/test";

const SHOTS = process.env.MACA_SHOTS_DIR;
const TEXTO = "# Plan\n\nLa memoria vive en el hipocampo. Otra frase aquí.\n\nSegundo párrafo que sigue.\n";

const creadas: string[] = [];

const editor = (page: Page) => page.getByRole("textbox", { name: "Texto de la nota" });

async function abrirNota(page: Page, request: import("@playwright/test").APIRequestContext, path: string) {
  const respuesta = await request.post("/api/notes", { data: { path, content: TEXTO } });
  expect(respuesta.status()).toBe(201);
  creadas.push(path);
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

test("AC8: Dibujar muestra el SVG bajo su párrafo y sus trazos se animan con stroke-dashoffset", async ({ page, request }) => {
  await abrirNota(page, request, "dib/ac8.md");
  await seleccionarPrimeraFrase(page);
  await expect(page.getByRole("toolbar", { name: "Acciones sobre el texto seleccionado" })).toBeVisible();

  await page.evaluate(() => {
    const muestras = new Set<string>();
    (window as unknown as { __offsets: Set<string> }).__offsets = muestras;
    const tomar = () => {
      for (const trazo of document.querySelectorAll(".dibujo path")) {
        muestras.add(getComputedStyle(trazo).strokeDashoffset);
      }
      requestAnimationFrame(tomar);
    };
    requestAnimationFrame(tomar);
  });

  await pedirDibujo(page);

  const dibujo = page.getByTestId("dibujo");
  await expect(dibujo).toBeVisible();
  await expect(dibujo.locator("path")).toHaveCount(1);
  await expect(dibujo.locator("circle")).toHaveCount(1);
  await expect(dibujo).toContainText("Boceto de prueba");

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

  await expect
    .poll(async () => page.evaluate(() => (window as unknown as { __offsets: Set<string> }).__offsets.size), { timeout: 5000 })
    .toBeGreaterThan(1);
  const valores = await page.evaluate(() => [...(window as unknown as { __offsets: Set<string> }).__offsets]);
  expect(valores.some((v) => parseFloat(v) > 0)).toBe(true);

  await expect(page.getByTestId("trabajando")).toHaveCount(0);
  await page.keyboard.press("ArrowRight");
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/dibujo-${page.viewportSize()?.width ?? 0}.png` });

  await page.reload();
  await expect(page.getByTestId("dibujo")).toBeVisible();
  const trazo = page.getByTestId("dibujo").locator("path");
  await expect(trazo).toHaveCSS("stroke-dashoffset", "0px");
  const largo = await trazo.evaluate((el) => (el as SVGGeometryElement).getTotalLength());
  expect(largo).toBeGreaterThan(0);
});

test("con movimiento reducido el dibujo aparece completo sin animar", async ({ page, request }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await abrirNota(page, request, "dib/reducido.md");
  await seleccionarPrimeraFrase(page);
  await pedirDibujo(page);
  const trazo = page.getByTestId("dibujo").locator("path");
  await expect(trazo).toHaveCount(1);
  const estilo = await trazo.evaluate((el) => (el as SVGElement).style.strokeDashoffset);
  expect(estilo).toBe("");
  await expect(page.getByTestId("trabajando")).toHaveCount(0);
});

test("un dibujo sin lugar queda en Dibujos sin lugar", async ({ page, request }) => {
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
  const largo = await seccion.getByTestId("dibujo").locator("path").evaluate((el) => (el as SVGGeometryElement).getTotalLength());
  expect(largo).toBeGreaterThan(0);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/dibujo-huerfano-${page.viewportSize()?.width ?? 0}.png` });
});

test("capturas del dibujo a 390, 1024 y 1440 px", async ({ page, request }) => {
  test.skip(!SHOTS, "solo se corre con MACA_SHOTS_DIR");
  await abrirNota(page, request, "dib/capturas.md");
  await seleccionarPrimeraFrase(page);
  await pedirDibujo(page);
  await expect(page.getByTestId("dibujo")).toBeVisible();
  await expect(page.getByTestId("trabajando")).toHaveCount(0);
  for (const ancho of [390, 1024, 1440]) {
    await page.setViewportSize({ width: ancho, height: 800 });
    await page.waitForTimeout(600);
    await page.screenshot({ path: `${SHOTS}/dibujo-ancho-${ancho}.png` });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  }
});
