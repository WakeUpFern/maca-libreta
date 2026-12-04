import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { PALETA } from "../../src/app/(ui)/paleta-texto";

const SHOTS = process.env.MACA_SHOTS_DIR;
const CIAN = PALETA.find((c) => c.id === "cian")!;
const creadas: string[] = [];

const editor = (page: Page) => page.getByRole("textbox", { name: "Texto de la nota" });
const menu = (page: Page) => page.getByRole("toolbar", { name: "Acciones sobre el texto seleccionado" });

async function crearNota(page: Page, nombre: string) {
  await page.goto("/");
  await page.getByRole("button", { name: "Crear una nota" }).first().click();
  const dialogo = page.getByRole("dialog", { name: "Crear una nota" });
  await dialogo.getByLabel("Nombre de la nota").fill(nombre);
  await dialogo.getByRole("button", { name: "Crear la nota" }).click();
  await expect(dialogo).toBeHidden();
  creadas.push(`${nombre}.md`);
  await editor(page).click();
}

test.afterEach(async ({ request }) => {
  for (const path of creadas.splice(0)) {
    const respuesta = await request.delete(`/api/note?path=${encodeURIComponent(path)}`);
    expect(respuesta.status(), `borrar ${path}: ${await respuesta.text()}`).toBe(204);
  }
});

function contenido(nombre: string): string {
  const dir = process.env.MACA_E2E_VAULT;
  if (!dir) throw new Error("MACA_E2E_VAULT no está definido: lo fija playwright.config.ts");
  return readFileSync(join(dir, `${nombre}.md`), "utf8");
}

async function esperarContenido(page: Page, nombre: string, esperado: string) {
  await expect(page.getByTestId("estado-guardado")).toHaveAttribute("data-estado", "guardado");
  await expect.poll(() => contenido(nombre)).toBe(esperado);
}

/** Escribe `texto` y selecciona la última palabra con el teclado. */
async function escribirYSeleccionarUltima(page: Page, texto: string) {
  await page.keyboard.type(texto);
  await page.keyboard.press("Shift+Control+ArrowLeft");
  await expect(menu(page)).toBeVisible();
}

test("no hay barra de formato fija: el formato aparece al seleccionar", async ({ page }) => {
  await crearNota(page, "editor-sin-barra");
  await page.keyboard.type("hola mundo");
  await expect(page.getByRole("toolbar", { name: "Formato" })).toHaveCount(0);
  await expect(page.locator(".barra-formato")).toHaveCount(0);
  await expect(menu(page)).toHaveCount(0);
  await page.keyboard.press("Shift+Control+ArrowLeft");
  await expect(menu(page).getByRole("group", { name: "Formato de la selección" })).toBeVisible();
  await expect(menu(page).getByLabel("Pídele a Maca")).toBeVisible();
});

test("«Subrayado» y «Color» guardan <u> y <span style> en el .md", async ({ page }) => {
  await crearNota(page, "editor-subrayado-color");
  await escribirYSeleccionarUltima(page, "hola palabra");
  await menu(page).getByRole("button", { name: "Subrayado" }).click();
  await expect(menu(page).getByRole("button", { name: "Subrayado" })).toHaveAttribute("aria-pressed", "true");
  await menu(page).getByRole("button", { name: "Color", exact: true }).click();
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/editor-paleta.png` });
  await menu(page).getByRole("group", { name: "Color de letra" }).getByRole("button", { name: CIAN.nombre }).click();
  await esperarContenido(
    page,
    "editor-subrayado-color",
    `hola <u><span style="color:${CIAN.letra}">palabra</span></u>`,
  );
  await expect(editor(page)).toBeFocused();
});

test("aplicar el mismo formato dos veces lo quita", async ({ page }) => {
  await crearNota(page, "editor-alternar");
  await escribirYSeleccionarUltima(page, "hola palabra");
  const negrita = menu(page).getByRole("button", { name: "Negrita" });
  await negrita.click();
  await expect(negrita).toHaveAttribute("aria-pressed", "true");
  await esperarContenido(page, "editor-alternar", "hola **palabra**");
  await menu(page).getByRole("button", { name: "Negrita" }).click();
  await esperarContenido(page, "editor-alternar", "hola palabra");
});

test("atajos: Ctrl+B, Ctrl+Shift+X y Ctrl+Shift+H", async ({ page }) => {
  await crearNota(page, "editor-atajos");
  await escribirYSeleccionarUltima(page, "hola palabra");
  await page.keyboard.press("Control+b");
  await page.keyboard.press("Control+Shift+x");
  await page.keyboard.press("Control+Shift+h");
  await esperarContenido(page, "editor-atajos", "hola **~~==palabra==~~**");
});

test("«Tipo de texto» vuelve la línea un título 2", async ({ page }) => {
  await crearNota(page, "editor-titulo");
  await escribirYSeleccionarUltima(page, "Mi título");
  await menu(page).getByRole("button", { name: /Tipo de texto/ }).click();
  await menu(page).getByRole("button", { name: "Título 2" }).click();
  await esperarContenido(page, "editor-titulo", "## Mi título");
});

test("los marcadores se ocultan fuera de su tramo y el título se ve al escribir «# »", async ({ page }) => {
  await crearNota(page, "editor-en-vivo");
  await page.keyboard.type("# ");
  await expect(page.locator(".cm-line.cm-md-h1")).toHaveCount(1);
  await page.keyboard.type("Plan\n\nuna **idea** clave");
  await page.keyboard.press("Control+Home");
  const parrafo = page.locator(".cm-line").nth(2);
  await expect(parrafo).toHaveText("una idea clave");
  await page.keyboard.press("Control+End");
  await page.keyboard.press("Home");
  for (let i = 0; i < "una **id".length; i++) await page.keyboard.press("ArrowRight");
  await expect(parrafo).toHaveText("una **idea** clave");
  await expect(page.locator(".cm-line").first()).toHaveText("Plan");
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/editor-en-vivo.png` });
  await esperarContenido(page, "editor-en-vivo", "# Plan\n\nuna **idea** clave");
});

test("Enter continúa una lista con viñetas", async ({ page }) => {
  await crearNota(page, "editor-lista");
  await page.keyboard.type("- a");
  await page.keyboard.press("Enter");
  await page.keyboard.type("b");
  await esperarContenido(page, "editor-lista", "- a\n- b");
});

test("a 390 px el menú cabe sin desbordar la página", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await crearNota(page, "editor-movil");
  await escribirYSeleccionarUltima(page, "hola palabra");
  await menu(page).getByRole("button", { name: "Color", exact: true }).click();
  const caja = await menu(page).boundingBox();
  expect(caja).not.toBeNull();
  expect((caja?.x ?? 0) + (caja?.width ?? 0)).toBeLessThanOrEqual(390);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/editor-movil.png` });
});
