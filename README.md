# Maca Libreta

Una app de notas donde la IA piensa contigo sin adueñarse de lo que escribes. Escribes en markdown; la IA puede comentar párrafos, hacer preguntas, dibujar diagramas debajo del texto y, solo si lo pides, editar la nota. Cada cambio de la IA es un commit de git que puedes ver y revertir.

Las notas son archivos `.md` dentro de un vault: una carpeta que es un repositorio git. Funciona con cualquier proveedor compatible con OpenAI (NVIDIA NIM, DeepSeek, Qwen, OpenRouter, etc.) y con modelos locales de Ollama.

Licencia: MIT.

## Arrancar con Docker

Requisitos: Docker con Compose v2.24 o superior.

1. Copia la plantilla de variables y llénala:

   ```sh
   cp .env.example .env
   ```

2. Elige la carpeta del vault. Por defecto es `./vault`; para usar otra, define `MACA_VAULT` en `.env` con una ruta absoluta. La carpeta debe ser escribible por el usuario `1000` (el usuario `node` del contenedor):

   ```sh
   mkdir -p vault && sudo chown 1000:1000 vault
   ```

3. Levanta la app:

   ```sh
   docker compose up -d --build
   ```

4. Abre <http://127.0.0.1:3000>.

Si el vault está vacío, el servidor lo inicializa como repositorio git con un commit inicial.

El puerto se publica solo en `127.0.0.1`. La app no tiene autenticación: no la expongas a la red.

## Configurar un proveedor

La configuración del vault vive en `.notes-app/config.json` dentro de la carpeta del vault. El servidor lo crea con un proveedor Ollama por defecto. Para agregar un proveedor compatible con OpenAI, edita el archivo y guarda la key en `.env`:

```json
{
  "providers": [
    {
      "id": "nim",
      "kind": "openai-compatible",
      "baseURL": "https://integrate.api.nvidia.com/v1",
      "apiKeyEnv": "NVIDIA_API_KEY",
      "models": ["moonshotai/kimi-k3.1-pro", "nvidia/nemotron-3.5-lightning-30b-a3b"]
    }
  ],
  "defaultModel": { "provider": "nim", "model": "moonshotai/kimi-k3.1-pro" }
}
```

El campo Modelo de «Ajustes» sugiere la lista `models` y acepta cualquier otro ID.

- `apiKeyEnv` es el **nombre** de la variable de entorno, nunca la key. La key va en `.env`, por ejemplo `NVIDIA_API_KEY=...`.
- Reinicia el contenedor tras cambiar `.env`: `docker compose up -d`.
- Verifica la `baseURL` en la documentación de cada proveedor. El modelo debe soportar herramientas (tool calling) y streaming.

## Ollama en el host

Para usar un modelo local, Ollama debe escuchar en una dirección que el contenedor alcance. Desde el contenedor, el host se alcanza como `host.docker.internal`, ya configurado en `docker-compose.yml`:

```json
{
  "providers": [
    { "id": "ollama", "kind": "ollama", "baseURL": "http://host.docker.internal:11434/v1" }
  ],
  "defaultModel": { "provider": "ollama", "model": "qwen3" }
}
```

En el host, arranca Ollama con `OLLAMA_HOST=0.0.0.0 ollama serve`, o configura la misma variable en el servicio de Ollama.

## Maca proactiva (opcional)

Maca puede intervenir sola cuando guardas un cambio, a través de un router de decisiones. El router corre en un contenedor aparte, `laya`, que solo se levanta con su perfil:

```sh
# En .env: LAYA_API_KEY=<una clave cualquiera>, MACA_ROUTER=laya, MACA_ROUTER_URL=http://laya:8000 y MACA_ROUTER_KEY=<la misma clave>
docker compose --profile buddy up -d --build
```

- Descarga: unos 1.8 GB de imagen y unos 650 MB de pesos de Hugging Face en el primer arranque (volumen `laya-cache`).
- RAM esperada: unos 1.6 GiB en CPU, medidos con el modelo `multilingual`.
- El puerto de `laya` no se publica al host. Solo `maca` lo alcanza en `http://laya:8000`.
- Sin el perfil, `docker compose up` no construye ni arranca `laya`, y Maca se queda callada.

## Desarrollo sin Docker

Requisitos: Node 22 y pnpm 10.

```sh
corepack enable
pnpm install --frozen-lockfile
MACA_VAULT_DIR=$HOME/maca-notas pnpm dev
```

Comandos útiles: `pnpm test` (pruebas), `pnpm typecheck` (revisión de tipos), `pnpm build` (build de producción).

## Variables de entorno

| Variable | Uso |
| --- | --- |
| `MACA_VAULT` | Carpeta del vault en el host (solo Docker Compose). Default `./vault`. |
| `MACA_VAULT_DIR` | Carpeta del vault dentro del proceso. En Docker es `/vault` y no se cambia. |
| `MACA_USER_NAME`, `MACA_USER_EMAIL` | Autor de los commits del usuario si `config.json` no existe. Default `Maca <maca@maca.local>`. |
| `*_API_KEY` | Keys de proveedores, con los nombres que indique `apiKeyEnv`. |

Las keys nunca se escriben en el vault, en los logs, en los commits ni en la imagen. El `.env` queda fuera de la imagen por `.dockerignore`.

## Licencia

MIT. Ver [LICENSE](LICENSE).
