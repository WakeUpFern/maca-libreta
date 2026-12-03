import { expect, test, type APIRequestContext, type Page } from "@playwright/test";

const TEXTO = "# Plan\n\nLa memoria vive en el hipocampo. Otra frase aquí.\n";
const NUEVO = " Además, el sueño consolida lo aprendido durante el día anterior.";

const creadas: string[] = [];

const editor = (page: Page) => page.getByRole("textbox", { name: "Texto de la nota" });

async function crearNota(request: APIRequestContext, path: string) {
  const respuesta = await request.post("/api/notes", { data: { path, content: TEXTO } });
  expect(respuesta.status()).toBe(201);
  creadas.push(path);
}

test.afterEach(async ({ request }) => {
  for (const path of creadas.splice(0)) {
    const respuesta = await request.delete(`/api/note?path=${encodeURIComponent(path)}`);
    expect(respuesta.status(), `borrar ${path}: ${await respuesta.text()}`).toBe(204);
  }
});

test("escribir un párrafo deja un comentario de Maca sin pulsar nada", async ({ page, request }) => {
  test.setTimeout(240_000);
  const path = "maca/lee.md";
  await crearNota(request, path);
  await page.goto(`/?nota=${encodeURIComponent(path)}`);
  await expect(editor(page)).toBeVisible();
  await page.getByRole("button", { name: "Abrir comentarios" }).click();

  await editor(page).click();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.type(NUEVO);
  await expect(page.getByTestId("estado-guardado")).toHaveAttribute("data-estado", "guardado");

  await expect(page.getByTestId("comentario")).not.toHaveCount(0, { timeout: 120_000 });
  await expect(page.getByTestId("trabajando")).toHaveCount(0);
});
