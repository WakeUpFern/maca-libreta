import { execFileSync } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";

const TEXTO = "# Plan\n\nLa memoria vive en el hipocampo. Otra frase aquí.\n";
const CARPETA = "ctx034";
const NOTA = `${CARPETA}/nota.md`;
const CONTEXTO = `${CARPETA}/AGENTS.md`;
const MEMORIA = `${CARPETA}/.maca/memoria.md`;
const RECUERDO = "Usar tablas en los resúmenes";

const creadas: string[] = [];

const editor = (page: Page) => page.getByRole("textbox", { name: "Texto de la nota" });
const vaultDir = () => {
  const dir = process.env.MACA_E2E_VAULT;
  if (!dir) throw new Error("falta MACA_E2E_VAULT");
  return dir;
};

async function crearNota(request: APIRequestContext, path: string) {
  const respuesta = await request.post("/api/notes", { data: { path, content: TEXTO } });
  expect(respuesta.status()).toBe(201);
  creadas.push(path);
}

async function abrirNota(page: Page, path: string) {
  await page.goto(`/?nota=${encodeURIComponent(path)}`);
  await expect(editor(page)).toBeVisible();
}

async function commitDeMemoriaDeLaIa() {
  const archivo = join(vaultDir(), MEMORIA);
  await mkdir(dirname(archivo), { recursive: true });
  await writeFile(archivo, `# Memoria\n\n## Decisiones\n- ${RECUERDO}\n`);
  const identidad = { GIT_AUTHOR_NAME: "mock/test", GIT_AUTHOR_EMAIL: "ai@local", GIT_COMMITTER_NAME: "mock/test", GIT_COMMITTER_EMAIL: "ai@local" };
  const opciones = { cwd: vaultDir(), env: { ...process.env, ...identidad } };
  execFileSync("git", ["add", MEMORIA], opciones);
  execFileSync("git", ["commit", "--no-verify", "--no-gpg-sign", "-m", "maca: memoria", "--", MEMORIA], opciones);
}

test.afterEach(async ({ request }) => {
  for (const path of creadas.splice(0)) {
    const respuesta = await request.delete(`/api/note?path=${encodeURIComponent(path)}`);
    expect(respuesta.status(), `borrar ${path}: ${await respuesta.text()}`).toBe(204);
  }
});

test("crear el contexto de la carpeta lo pone primero y un turno muestra que lo leyó", async ({ page, request }) => {
  await crearNota(request, NOTA);
  await abrirNota(page, NOTA);

  await page.getByRole("button", { name: `Crear contexto de la carpeta ${CARPETA}` }).click();
  creadas.push(CONTEXTO);
  const arbol = page.getByRole("navigation", { name: "Notas" });
  const filas = arbol.locator("li > button.arbol-nota");
  await expect(filas.first()).toContainText("Contexto de la carpeta");
  await expect(editor(page)).toContainText("## Objetivo");
  await expect(page.getByRole("button", { name: `Crear contexto de la carpeta ${CARPETA}` })).toHaveCount(0);

  await arbol.getByRole("button", { name: "nota", exact: true }).click();
  await expect(editor(page)).toContainText("hipocampo");
  await page.getByRole("button", { name: "Revisar la nota" }).click();
  const barra = page.getByTestId("uso-turno");
  await expect(barra).toContainText("Leyó 1 archivo de contexto");
  await barra.getByText("Leyó 1 archivo de contexto").click();
  await expect(barra.getByRole("list", { name: "Archivos de contexto leídos" })).toContainText(CONTEXTO);
  await expect(page.getByTestId("trabajando")).toHaveCount(0);
});

test("lo que Maca recuerda se ve, se edita y su commit se puede revertir desde el historial", async ({ page, request }) => {
  await crearNota(request, NOTA);
  await abrirNota(page, NOTA);
  await commitDeMemoriaDeLaIa();

  await page.getByRole("button", { name: `Lo que Maca recuerda en ${CARPETA}` }).click();
  const panel = page.getByRole("dialog", { name: "Lo que Maca recuerda" });
  await expect(panel.getByRole("region", { name: "En esta carpeta" })).toContainText(RECUERDO);
  await expect(panel.getByRole("region", { name: "Sobre ti" })).toContainText("todavía no sabe");
  await panel.getByRole("button", { name: "Cerrar", exact: true }).first().click();
  await expect(panel).toBeHidden();

  await page.getByRole("button", { name: "Más" }).click();
  await page.getByRole("button", { name: "Historial" }).click();
  const historial = page.getByRole("dialog", { name: /Historial de/ });
  const commit = historial.locator("button[data-sha]").filter({ hasText: "Memoria" }).first();
  await expect(commit).toBeVisible();
  await commit.click();
  await expect(historial.getByLabel("Diff del cambio")).toContainText(RECUERDO);
  await historial.getByRole("button", { name: "Revertir este cambio" }).click();
  await expect(historial.locator("button[data-sha]").first()).toContainText("revert:");
  await historial.getByRole("button", { name: "Cerrar", exact: true }).click();
  await expect(historial).toBeHidden();

  await page.getByRole("button", { name: `Lo que Maca recuerda en ${CARPETA}` }).click();
  await expect(panel.getByRole("region", { name: "En esta carpeta" })).toContainText("todavía no recuerda nada");
  const bloque = panel.getByRole("region", { name: "En esta carpeta" });
  await bloque.getByRole("button", { name: "Editar" }).click();
  await bloque.getByRole("textbox").fill("# Memoria\n\n## Decisiones\n- Escribir en segunda persona\n");
  await bloque.getByRole("button", { name: "Guardar" }).click();
  await expect(bloque).toContainText("Escribir en segunda persona");
  const leida = (await (await request.get(`/api/memory?folder=${CARPETA}`)).json()) as { memory: string | null };
  expect(leida.memory).toContain("Escribir en segunda persona");
});

test("Ajustes guarda la memoria desactivada y el perfil fuera del historial", async ({ page, request }) => {
  const original = await (await request.get("/api/config")).json();
  try {
    await page.goto("/");
    await page.getByRole("button", { name: "Ajustes de la app" }).click();
    const dialogo = page.getByRole("dialog", { name: "Ajustes", exact: true });
    await dialogo.getByRole("tab", { name: "Memoria" }).click();
    await dialogo.getByLabel("Que Maca recuerde lo que aprende").uncheck();
    await dialogo.getByLabel(/Guardar mi perfil en el historial/).uncheck();
    await dialogo.getByRole("button", { name: "Guardar ajustes" }).click();
    await expect(dialogo).toBeHidden();
    const config = (await (await request.get("/api/config")).json()) as { memory: { enabled: boolean; personaInGit: boolean } };
    expect(config.memory).toMatchObject({ enabled: false, personaInGit: false });
  } finally {
    const restaurada = await request.put("/api/config", { data: original });
    expect(restaurada.ok()).toBe(true);
  }
});
