# Afinar a Laya con tus decisiones

El router guarda cada decisión en `.notes-app/router/decisiones.jsonl` del vault, junto con lo que hiciste después. Ese archivo contiene diffs de tus notas: está en el `.gitignore` del vault y nunca entra a un commit. Aquí solo se juntan datos; Maca no ajusta a Laya sola.

## Qué se registra

Una línea por decisión: `id`, `at`, `notePath`, `state` (el texto exacto que recibió el router), `decision`, `commentIds`, `outcome` y `outcomeAt`.

| `outcome` | Cuándo |
| --- | --- |
| `pending` | El router intervino y todavía no pasó nada con el comentario. |
| `accepted` | Se aplicó la sugerencia, o resolviste el comentario después de editar el pasaje. |
| `replied` | Respondiste en el hilo. Si luego lo resuelves, pasa a `accepted` o `dismissed`. |
| `dismissed` | Resolviste el comentario sin tocar el pasaje, o pulsaste «Esto no ayudó». |
| `ignored` | Pasaron siete días sin nada. Se calcula la próxima vez que se lee el registro. |
| `silent` | El router calló, o `think` no dejó comentarios. |

`accepted`, `dismissed` y `silent` son definitivos. `pending`, `replied` e `ignored` todavía pueden cambiar.

## Exportar el CSV

Con la app corriendo:

```bash
curl -o router-dataset.csv http://localhost:3000/api/router/dataset
```

Columnas: `state,intervenir,como`.

- `accepted` y `replied`: `intervenir=1` y `como` es lo que eligió el router (`explicar`, `cuestionar`, `dibujar` o `sugerir`).
- `dismissed`: `intervenir=0`, `como=callar`.
- `ignored`, `pending` y `silent` no se exportan. (Marcar un silencio como «aquí sí quería ayuda» queda para más adelante.)

El campo `state` tiene saltos de línea y comillas; el CSV los cita según RFC 4180.

## Mínimo de filas

`laya fit` pide **al menos 35 filas etiquetadas** (`VegaAgent.min_rows`, según el README de Laya; ver `docs/router/laya-spike.md`, sección 3.3). El spike recomienda reevaluar el router cuando haya **100 o más** filas tuyas. Cuenta las filas antes de afinar:

```bash
python3 -c "import csv; print(sum(1 for _ in csv.reader(open('router-dataset.csv'))) - 1)"
```

## Correr `fit` en el contenedor `laya`

El servicio está en el perfil `buddy` de `docker-compose.yml`; los pesos y la calibración viven en el volumen `laya-cache`, montado en `/hf`.

```bash
docker compose --profile buddy cp router-dataset.csv laya:/hf/router-dataset.csv
docker compose --profile buddy exec laya laya fit --help
```

Revisa en esa salida los nombres exactos de los argumentos de tu versión (`laya[serve]==0.5.10`): no se probaron en este repo porque no había etiquetas. Salvo que la ayuda diga otra cosa, la forma es entregar el CSV y dejar el resultado dentro de `/hf`, por ejemplo `/hf/calibracion-router`. Es el mismo volumen que ve `laya-serve`, así que la calibración sobrevive a reinicios del contenedor.

## Cargar la calibración

1. Deja la calibración en el volumen `laya-cache` (ruta dentro del contenedor: bajo `/hf`).
2. Reinicia el servicio para que `laya-serve` la lea: `docker compose --profile buddy restart laya`.
3. Revisa las decisiones del buddy en las notas: con calibración, `intervenir` y `como` ya no deberían ser los de frío.

Mientras no cargues una calibración, el router sigue en frío y con S22 («si duda, callar») casi nunca interviene.
