import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";

const SHOTS = process.env.MACA_SHOTS_DIR;

async function crearNota(page: Page, nombre: string) {
  await page.getByRole("button", { name: "Crear una nota" }).first().click();
  const dialogo = page.getByRole("dialog", { name: "Crear una nota" });
  await dialogo.getByLabel("Nombre de la nota").fill(nombre);
  await dialogo.getByRole("button", { name: "Crear la nota" }).click();
  await expect(dialogo).toBeHidden();
}

async function esperarGuardado(page: Page) {
  await expect(page.getByTestId("estado-guardado")).toHaveAttribute("data-estado", "guardado");
}

test("crear, escribir, autosave, recargar, renombrar y borrar", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Todavía no tienes notas" })).toBeVisible();
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/vacio.png` });

  await crearNota(page, "ideas/pendientes");
  await expect(page.getByRole("heading", { level: 1, name: "pendientes" })).toBeVisible();
  await expect(page.getByRole("button", { name: "pendientes", exact: true })).toHaveAttribute("aria-current", "page");

  const editor = page.getByRole("textbox", { name: "Texto de la nota" });
  await editor.click();
  await page.keyboard.type("# Hola\n\nPrimera idea con **fuerza**.");
  await expect(page.getByTestId("estado-guardado")).toHaveAttribute("data-estado", "pendiente");
  await esperarGuardado(page);

  await page.reload();
  await expect(page.getByRole("textbox", { name: "Texto de la nota" })).toContainText("Primera idea con **fuerza**.");

  await page.getByRole("tab", { name: "Vista previa" }).click();
  await expect(page.getByTestId("vista-previa").locator("strong")).toHaveText("fuerza");
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/previa.png` });
  await page.getByRole("tab", { name: "Editar" }).click();

  await page.getByRole("button", { name: "Más" }).click();
  await page.getByRole("button", { name: "Renombrar" }).click();
  const renombrar = page.getByRole("dialog", { name: "Renombrar la nota" });
  await renombrar.getByLabel("Nombre de la nota").fill("ideas/hechas");
  await renombrar.getByRole("button", { name: "Renombrar" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "hechas" })).toBeVisible();
  await expect(page.getByRole("button", { name: "pendientes", exact: true })).toHaveCount(0);
  await expect(page.getByRole("textbox", { name: "Texto de la nota" })).toContainText("Primera idea");
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/editor.png` });

  await page.getByRole("button", { name: "Más" }).click();
  await page.getByRole("button", { name: "Borrar" }).click();
  const borrar = page.getByRole("dialog", { name: "¿Borrar «hechas»?" });
  await borrar.getByRole("button", { name: "Borrar la nota" }).click();
  await expect(page.getByRole("heading", { name: "Todavía no tienes notas" })).toBeVisible();
  await expect(page.getByRole("status").filter({ hasText: "Borraste «hechas»." })).toBeVisible();
});

test("el HTML crudo no se ejecuta en la vista previa", async ({ page }) => {
  await page.goto("/");
  await crearNota(page, "html");
  await page.getByRole("textbox", { name: "Texto de la nota" }).click();
  await page.keyboard.type('<img src=x onerror="window.__xss=1"> <script>window.__xss=1</script>');
  await esperarGuardado(page);
  await page.getByRole("tab", { name: "Vista previa" }).click();
  await expect(page.getByTestId("vista-previa").locator("img, script")).toHaveCount(0);
  expect(await page.evaluate(() => (window as unknown as { __xss?: number }).__xss)).toBeUndefined();
});

test("a 390 px la lista de notas se abre desde el botón de la barra", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto("/");
  await crearNota(page, "movil");
  await page.getByRole("button", { name: "Abrir la lista de notas" }).click();
  await expect(page.getByRole("navigation", { name: "Notas" })).toBeVisible();
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/movil.png` });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

function contenido(nombre: string): string {
  const dir = process.env.MACA_E2E_VAULT;
  if (!dir) throw new Error("MACA_E2E_VAULT no está definido: lo fija playwright.config.ts");
  return readFileSync(join(dir, `${nombre}.md`), "utf8");
}

async function esperarContenido(nombre: string, esperado: string) {
  await expect.poll(() => contenido(nombre)).toBe(esperado);
}

test.describe("formato de texto", () => {
  test("la barra aplica negrita a la palabra seleccionada", async ({ page }) => {
    await page.goto("/");
    await crearNota(page, "formato-barra");
    const editor = page.getByRole("textbox", { name: "Texto de la nota" });
    await editor.click();
    await page.keyboard.type("hola palabra fin");
    for (let i = 0; i < " fin".length; i++) await page.keyboard.press("ArrowLeft");
    await page.keyboard.press("Shift+Control+ArrowLeft");
    const negrita = page.getByRole("toolbar", { name: "Formato" }).getByRole("button", { name: "Negrita" });
    await expect(negrita).toHaveAttribute("aria-pressed", "false");
    await negrita.click();
    await expect(negrita).toHaveAttribute("aria-pressed", "true");
    await expect(editor).toBeFocused();
    await esperarGuardado(page);
    await esperarContenido("formato-barra", "hola **palabra** fin");
  });

  test("Ctrl+B aplica negrita", async ({ page }) => {
    await page.goto("/");
    await crearNota(page, "formato-atajo");
    await page.getByRole("textbox", { name: "Texto de la nota" }).click();
    await page.keyboard.type("hola palabra");
    await page.keyboard.press("Shift+Control+ArrowLeft");
    await page.keyboard.press("Control+b");
    await esperarGuardado(page);
    await esperarContenido("formato-atajo", "hola **palabra**");
  });

  test("el menú de párrafo antepone ## con «Título 2»", async ({ page }) => {
    await page.goto("/");
    await crearNota(page, "formato-titulo");
    await page.getByRole("textbox", { name: "Texto de la nota" }).click();
    await page.keyboard.type("Mi título");
    await page.getByRole("button", { name: /Estilo de párrafo/ }).click();
    await page.getByRole("button", { name: "Título 2" }).click();
    await esperarGuardado(page);
    await esperarContenido("formato-titulo", "## Mi título");
    await expect(page.getByRole("button", { name: /Estilo de párrafo/ })).toContainText("Título 2");
  });

  test("Enter continúa una lista con viñetas", async ({ page }) => {
    await page.goto("/");
    await crearNota(page, "formato-lista");
    await page.getByRole("textbox", { name: "Texto de la nota" }).click();
    await page.keyboard.type("- a");
    await page.keyboard.press("Enter");
    await page.keyboard.type("b");
    await esperarGuardado(page);
    await esperarContenido("formato-lista", "- a\n- b");
  });

  test("la barra se recorre con flechas y cabe a 390 px", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 800 });
    await page.goto("/");
    await crearNota(page, "formato-teclado");
    const barra = page.getByRole("toolbar", { name: "Formato" });
    await page.getByRole("button", { name: /Estilo de párrafo/ }).focus();
    await page.keyboard.press("ArrowRight");
    await expect(barra.getByRole("button", { name: "Negrita" })).toBeFocused();
    await page.keyboard.press("End");
    await expect(barra.getByRole("button", { name: "Separador" })).toBeFocused();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });
});
