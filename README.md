# Maca Libreta

Una app de notas donde la IA piensa contigo sin adueñarse de lo que escribes. Escribes en markdown; la IA puede comentar párrafos, hacer preguntas, crear lienzos (HTML interactivo o markdown) debajo del texto y, solo si lo pides, editar la nota. Cada cambio de la IA es un commit de git que puedes ver y revertir.

Las notas son archivos `.md` dentro de un vault: una carpeta que es un repositorio git. El motor por defecto es Claude Code, a través de tu propia sesión. También funciona con cualquier proveedor compatible con OpenAI (NVIDIA NIM, DeepSeek, Qwen, OpenRouter, etc.) y con modelos locales de Ollama.

Licencia: MIT.

## 1. Requisitos

- **Node 22** y **pnpm 10.28.0**, la versión fijada en `package.json`. Con `corepack enable` pnpm se instala en esa versión.
- **git**. Cada cambio de tus notas queda como commit.
- **Uno de estos motores:**
  - **Claude Code**: tu sesión de Claude Code (ver la sección 3).
  - **Ollama** en tu máquina, o cualquier API compatible con OpenAI (ver la sección 4).

Docker es opcional (sección 5).

## 2. Instalar y correr en tu máquina

Es la forma principal. Maca corre como un proceso de Node en tu máquina y usa directamente tu sesión de Claude Code.

```sh
corepack enable
pnpm install --frozen-lockfile
pnpm build
MACA_VAULT_DIR=$HOME/maca-notas pnpm start
```

Abre <http://127.0.0.1:3000>.

- `MACA_VAULT_DIR` es la carpeta de tu vault. Si no la defines, Maca usa `~/maca-notas`. Si la carpeta no existe, Maca la crea; si no es un repositorio de git, la inicializa con un commit inicial.
- Para desarrollo con recarga automática, usa `pnpm dev` en lugar de `pnpm build` y `pnpm start`.
- La configuración de Maca vive en `.notes-app/config.json` dentro del vault.
- Maca no tiene autenticación. Córrela solo en tu máquina y no la expongas a la red.

## 3. Motor Claude Code

Instala Claude Code y corre `claude` una vez para iniciar sesión. Maca usa esa sesión y nunca ve tus credenciales.

Maca trae su propio binario de Claude Code dentro del Claude Agent SDK, así que no necesitas que `claude` esté en el `PATH` para correrla. Solo necesitas haber iniciado sesión una vez.

Alternativa: define `ANTHROPIC_API_KEY` en el entorno del proceso que corre Maca, por ejemplo en `.env`, que Next.js carga al arrancar.

**Términos de uso.** Con tu propia sesión, Maca es uso personal en tu máquina, igual que usar Claude Code directamente. Si vas a usar Maca de otra forma, por ejemplo para ofrecerla a otras personas o dentro de un producto, usa una API key. Consulta los [términos de Claude Code](https://code.claude.com/docs/en/legal-and-compliance).

## 4. Otros motores

Si no quieres usar Claude Code, usa Ollama o una API compatible con OpenAI. Maca lee los proveedores de `.notes-app/config.json` dentro del vault. Ejemplo con NVIDIA NIM:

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
- Reinicia Maca tras cambiar `.env`.
- Verifica la `baseURL` en la documentación de cada proveedor. El modelo debe soportar herramientas (tool calling) y streaming.

Para Ollama corriendo en tu máquina:

```json
{
  "providers": [
    { "id": "ollama", "kind": "ollama", "baseURL": "http://127.0.0.1:11434/v1" }
  ],
  "defaultModel": { "provider": "ollama", "model": "qwen3" }
}
```

## Usar tu libreta desde Claude

Claude, desde cualquier carpeta, puede leer, buscar, comentar y crear notas de tu libreta. Puede editar cualquier nota. Cada cambio de Claude es un commit con autor `claude-externo` que se revierte desde el historial.

Requisito: Maca corriendo (`pnpm start`).

### Claude Code

```bash
claude mcp add --scope user maca-libreta -- pnpm --dir /ruta/a/maca-libreta mcp
```

### Claude Desktop

En el archivo de configuración de Claude Desktop (`claude_desktop_config.json`), agrega el servidor `maca-libreta` dentro de `mcpServers`:

```json
{
  "mcpServers": {
    "maca-libreta": {
      "command": "pnpm",
      "args": ["--dir", "/ruta/a/maca-libreta", "mcp"],
      "env": {
        "MACA_URL": "http://127.0.0.1:3000",
        "MACA_AGENT_NAME": "claude-externo"
      }
    }
  }
}
```

`MACA_URL` y `MACA_AGENT_NAME` son opcionales; estos son sus valores por defecto.

### Variables

- `MACA_URL`: dónde está Maca. Default `http://127.0.0.1:3000`.
- `MACA_AGENT_NAME`: nombre del agente, que es el autor de sus commits. Default `claude-externo`. Solo minúsculas, números y guiones, hasta 32 caracteres.

### Seguridad

El MCP solo habla con Maca en tu máquina, y una página web no puede usar esa API.

### Desde otro dispositivo (Tailscale)

1. En la máquina donde corre Maca, publica la app dentro de tu tailnet:

   ```bash
   tailscale serve --bg 3000
   ```

2. La app queda en `https://<máquina>.<tailnet>.ts.net`.
3. En la otra máquina, clona el repo, corre `pnpm install` y registra el MCP apuntando a esa URL:

   ```bash
   claude mcp add --scope user -e MACA_URL=https://<máquina>.<tailnet>.ts.net maca-libreta -- pnpm --dir /ruta/a/maca-libreta mcp
   ```

**Nunca uses `tailscale funnel` ni expongas el puerto de Maca.** Maca no tiene autenticación; todo dispositivo de tu tailnet puede usarla.

## 5. Docker (opcional)

Docker sirve solo para Ollama o proveedores HTTP. El contenedor no tiene acceso a tu sesión de Claude Code, así que dentro de Docker el motor Claude Code no está disponible.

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

El puerto se publica solo en `127.0.0.1`. La app no tiene autenticación: no la expongas a la red.

Para usar Ollama del host desde el contenedor, el host se alcanza como `host.docker.internal`, ya configurado en `docker-compose.yml`:

```json
{
  "providers": [
    { "id": "ollama", "kind": "ollama", "baseURL": "http://host.docker.internal:11434/v1" }
  ],
  "defaultModel": { "provider": "ollama", "model": "qwen3" }
}
```

En el host, arranca Ollama con `OLLAMA_HOST=0.0.0.0 ollama serve`, o configura la misma variable en el servicio de Ollama.

### Router opcional (portero)

Maca siempre lee tus cambios guardados. Por defecto, un portero con Haiku decide si interviene y con qué modelo (Sonnet por defecto). Usa tu sesión de Claude Code, así que gasta cuota de tu suscripción. Para apagarlo, pon `"router": { "kind": "off" }` en `config.json`; entonces el modelo decide si comenta. En Ajustes, la pestaña Modelo deja elegir el tope de modelo que Maca puede usar sola (Haiku, Sonnet u Opus; Opus gasta mucha más cuota). Un router de decisiones distinto, con `kind` `laya` o `jev`, se configura solo en `config.json`; la interfaz no lo ofrece. El router `laya` corre en un contenedor aparte, que solo se levanta con su perfil:

```sh
# En .env: LAYA_API_KEY=<una clave cualquiera>, MACA_ROUTER_URL=http://laya:8000 y MACA_ROUTER_KEY=<la misma clave>
docker compose --profile buddy up -d --build
```

- Descarga: unos 1.8 GB de imagen y unos 650 MB de pesos de Hugging Face en el primer arranque (volumen `laya-cache`).
- RAM esperada: unos 1.6 GiB en CPU, medidos con el modelo `multilingual`.
- El puerto de `laya` no se publica al host. Solo `maca` lo alcanza en `http://laya:8000`.
- Sin el perfil, `docker compose up` no construye ni arranca `laya`, y con el router apuntando a un servicio caído Maca se queda callada.

## Variables de entorno

| Variable | Uso |
| --- | --- |
| `MACA_VAULT_DIR` | Carpeta del vault dentro del proceso. En el host, default `~/maca-notas`. En Docker es `/vault` y no se cambia. |
| `MACA_VAULT` | Carpeta del vault en el host (solo Docker Compose). Default `./vault`. |
| `MACA_USER_NAME`, `MACA_USER_EMAIL` | Autor de los commits del usuario si `config.json` no existe. Default `Maca <maca@maca.local>`. |
| `*_API_KEY` | Keys de proveedores, con los nombres que indique `apiKeyEnv`. `ANTHROPIC_API_KEY` es opcional para el motor Claude Code. |

Las keys nunca se escriben en el vault, en los logs, en los commits ni en la imagen. El `.env` queda fuera de la imagen por `.dockerignore`.

## Licencia

MIT. Ver [LICENSE](LICENSE).
