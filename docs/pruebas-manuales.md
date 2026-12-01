# Pruebas manuales

Lo que no se automatiza porque necesita un modelo real. Las pruebas automáticas usan `MACA_TEST_MODEL=mock` y corren con `pnpm test` y `pnpm e2e`.

## AC10: el mismo flujo con Ollama real

Criterio (SPEC §14.1): el flujo de comentar, escribir y dibujar funciona con Ollama sin cambiar código. La parte automática (el registro resuelve `openai-compatible` y `ollama` a modelos válidos) ya está en `pnpm test`. Esto es la prueba real, a mano.

### Preparación

1. Instala Ollama y baja un modelo con herramientas, por ejemplo `ollama pull qwen3`.
2. Arranca Ollama y comprueba que responde: `curl http://127.0.0.1:11434/api/tags` debe listar el modelo.
3. Usa un vault de prueba, nunca el real:

   ```sh
   export MACA_VAULT_DIR=$(mktemp -d)
   pnpm install --frozen-lockfile
   pnpm dev
   ```

   No definas `MACA_TEST_MODEL`: con `mock` la prueba no sirve.
4. Abre `http://localhost:3000`. Si la app corre en Docker, el proveedor debe apuntar a `http://host.docker.internal:11434/v1` y Ollama a `OLLAMA_HOST=0.0.0.0` (ver README, «Ollama en el host»).
5. Confirma que `$MACA_VAULT_DIR/.notes-app/config.json` tiene el proveedor `{ "id": "ollama", "kind": "ollama", ... }` y `defaultModel` `{ "provider": "ollama", "model": "<tu modelo>" }`. Si usas otro modelo, cámbialo en el selector de modelo de la interfaz o en ese archivo.
6. Abre el selector de modelo: debe listar los modelos de Ollama (viene de `GET /api/providers`).

### Pasos

Cada paso tiene un resultado esperado. Anota cuáles fallan.

1. **Crear nota.** Crea una nota «Memoria» con dos párrafos de texto real (unas 5 frases). Esperado: aparece `Memoria.md` en el vault y `git log -1` en el vault tiene tu autor.
2. **Modo comentar, Revisar la nota.** Con la nota en modo comentar, pulsa «Revisar la nota». Esperado: llegan comentarios en vivo con subrayado sobre el texto citado; el hilo se abre al hacer clic.
   - `git -C $MACA_VAULT_DIR status --porcelain` está vacío al terminar.
   - `git -C $MACA_VAULT_DIR show --stat HEAD` toca solo `.meta/.../comments.json`, no el `.md`.
   - `sha256sum` del `.md` es igual antes y después (invariante: en modo comentar el `.md` no cambia).
3. **Acciones sobre una selección.** Selecciona una frase y usa «Explicar», «Cuestionar» y «Preguntar». Esperado: cada una crea un comentario del tipo correspondiente.
4. **Responder a la IA.** En un hilo, escribe una respuesta y pulsa «Responder y pedir a la IA». Esperado: la IA añade su respuesta al mismo hilo.
5. **Dibujar.** Selecciona un párrafo y pulsa «Dibujar». Esperado: el SVG aparece bajo el párrafo con los trazos animándose; existe el archivo en `.meta/.../drawings/` y su contenido no tiene `<script>` ni atributos `on*`.
6. **Modo escribir y chat.** Cambia la nota a modo escribir, abre la pestaña Chat y pide: «Agrega una frase de cierre al final». Esperado:
   - la nota cambia;
   - hay exactamente un commit nuevo con autor del modelo (`ollama/<modelo>`, `ai@local`);
   - `git diff --numstat HEAD~1 HEAD` muestra solo las líneas tocadas.
7. **Revertir.** Abre Historial, elige el commit de IA y pulsa «Revertir este cambio». Esperado: la nota vuelve a como estaba y se crea un commit `revert:`.
8. **Ollama apagado.** Detén Ollama y lanza «Revisar la nota». Esperado: un aviso de error claro, sin commit nuevo y la nota intacta.
9. **Keys fuera del repo.** `grep -r "sk-" $MACA_VAULT_DIR` no encuentra nada (Ollama no usa key, pero la comprobación debe quedar limpia).

### Criterio de aprobación

AC10 pasa si los pasos 1 a 7 dan el resultado esperado con Ollama sin editar código ni cambiar de rama. Los modelos pequeños pueden no llamar bien a las herramientas: si un paso falla porque el modelo no produjo una llamada válida (y la app lo manejó con un aviso, sin tocar la nota), repite con un modelo más grande antes de dar el criterio por fallido.

Registra el resultado con modelo, versión de Ollama, fecha y los pasos que fallaron.
