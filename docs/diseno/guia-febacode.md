# Guía de diseño FEBAcode



Blueprint para las apps de FEBAcode, extraído del mockup de Sirio (repo WakeUpFern/Sirio). Versión publicada con previews vivas: https://claude.ai/artifact/Poiw18eb59MDkKjYu2zEFZ



Archivos junto a esta guía: `tokens.json` (todos los valores), `components/bundle.css` (CSS plano de cada componente), `components/<Nombre>/` (preview y reglas) y `fonts/`.



## Fundamentos



**Base neutra y suave, tinta FEBA para el texto y un solo color de acento del logo por producto.**

Todo producto de FEBAcode se reconoce por cuatro cosas: la tinta azul marino (`tinta`), un acento del logo usado con medida (`acento` cian o `coral`), la tipografía Manrope y las esquinas de 14 px (`radio-boton`). Lo demás es blanco, gris suave y aire. Sobrio: sin neones, sin degradados saturados, sin resplandores, sin vidrio translúcido, sin fondos negros.

Este sistema se extrajo del código de Sirio (`src/app/globals.css` y `src/components/ui` del repo WakeUpFern/Sirio) y es la base para las siguientes apps de FEBAcode. Lo que es propio de Sirio se marca como tal. Las secciones Marco y pantallas, Movimiento y Responsive completan este documento.

### Voz y textos

- Español de México, tuteando, frases cortas y verbos claros. El asistente de un producto habla en primera persona ("Estoy escribiendo el guion", "Te lo dejé en Hoy").
- Los botones dicen lo que hacen: "Pedir una pieza", "Pedir otra versión", "Abrir la demo". Nada de "Enviar" genérico si hay un verbo mejor.
- Los avisos dicen lo que pasó, en pasado y con el nombre del objeto: "Aprobaste «El intern y el deploy del viernes»."
- Los estados vacíos dicen qué hacer después: "Estás al día. Sirio te avisará cuando necesite algo."
- Los errores dicen qué pasó y qué hacer, sin disculpas.
- Sin emojis en la interfaz. Comillas latinas «…» para citar títulos. Mayúsculas solo en `etiqueta-grupo` (rótulos mono).
- Datos de ejemplo creíbles y propios; nunca testimonios, clientes ni métricas inventadas.

### Color

Tres colores vienen del logo: `tinta` #1A1F36, cian `acento` #00BFD8 y `coral` #F65F4C. El resto son neutros derivados de la tinta y tres colores de estado.

1. **Un acento por producto.** Cada producto elige cian o coral. El otro solo aparece dentro del logo. Nunca los dos como relleno grande en la misma pantalla. Sirio usa cian (herramienta de horas de uso; no compite con `error` ni `atencion`); febacode.com usa coral para vender.
2. **El acento es escaso:** como mucho una décima parte de la pantalla. Va en la acción principal, el elemento activo, el subrayado de dos palabras del titular, el segmento actual de un avance y la marca trabajando.
3. **El texto es `tinta`, nunca negro puro.** Jerarquía con `tinta` (principal), `tinta-2` (apoyo) y `tinta-3` (rótulos, horas, placeholders). Son la tinta aclarada, no grises neutros.
4. **Sobre el acento, texto `tinta`.** Blanco sobre cian da 2.2:1 y sobre coral 3.2:1; tinta sobre cian 7.3:1 y sobre coral 5.2:1.
5. **Acento como texto o trazo:** usa `acento-texto` (#00788A) para enlaces, iconos, anillo de foco e interruptor encendido. Para fondos suaves (selección, sección activa) usa `acento-suave`.
6. **Los estados tienen su color** (`listo`, `atencion`, `error`) y solo significan estado. `atencion` aparece solo donde algo espera tu aprobación.
7. **Superficies:** `fondo` para la app, `superficie` para todo lo que contiene, `superficie-2` para lo hundido. Bordes de 1 px en `linea`.
8. **Ningún color se escribe directo en un componente.** Todo sale de variables.
9. **Modo oscuro** (cuando exista): la `tinta` es el fondo. No hay tema oscuro definido todavía.

Contrastes medidos: `tinta` sobre `fondo` 15.2, `tinta-2` sobre `superficie` 8.0, `tinta-3` sobre `fondo` 4.6, `acento-texto` sobre `fondo` 4.8, `tinta` sobre `acento` 7.3, `listo` 5.4, `atencion` 4.7 y `error` 5.2 sobre `superficie`.

### Tipografía

- **Manrope variable** para todo. Títulos en peso 800 con tracking negativo (-0.01em en títulos chicos hasta -0.035em en el titular de portada) e interlineado 1.2 (1.05 en el titular). Cuerpo en 450. Etiquetas de campo en 600. Botones, pestañas y navegación en 700.
- **DM Mono** (400 y 500) para horas, fechas, duraciones, cifras, contadores, atajos, rótulos de grupo y antetítulos. Siempre con cifras tabulares.
- Instala las fuentes como paquetes (`@fontsource-variable/manrope`, `@fontsource/dm-mono`), no desde un servicio externo.
- Cuerpo base 14 px con interlineado 1.5; dentro de la app el texto corrido va a 13.5 px y lo secundario a 13 px. Es una herramienta de trabajo, densa pero legible.
- Escala de la app: `titulo-vista` 24 · `titulo-dialogo` 19 · `titulo-marca` 17 · `titulo-destacado` 15 · `titulo-tarjeta` 14 · `cuerpo-app` 13.5 · `secundario` 13 · `pequeno` 12.5 · `ayuda` 12 · `etiqueta-estado` 11.5. Escala de portada: 58 / 40 / 36 / 28 / 17 con párrafos de 16.5 y 15.5.
- Rótulo de grupo (`etiqueta-grupo`): DM Mono 11 px, 500, mayúsculas, tracking 0.08em, `tinta-3`. Va sobre listas y bloques: HILOS, OBJETIVO A 90 DÍAS, TEXTO DE LA PUBLICACIÓN.
- Subrayado de énfasis (`subrayado-acento`): línea en `acento` de 0.14em, separada 0.12em, sin cortar descendentes. Solo en dos palabras del titular de portada, como en febacode.com.
- Párrafos de portada a 460–560 px de ancho como máximo.

### Forma

| Elemento | Token | Valor |
| --- | --- | --- |
| Chips, pestaña dentro de su barra, avatar, miniaturas | `radio-chip` | 8 px |
| Botones, campos, compositor, filas de navegación, grupo de pestañas | `radio-boton` | 14 px |
| Tarjetas, paneles, avisos, burbujas, estado vacío | `radio-tarjeta` | 16 px |
| Diálogos, ventana de producto, contenedor de mini vistas | `radio-marco` | 20 px |
| Etiquetas de estado, contadores, puntos, interruptor | `radio-full` | píldora |

- Los botones no son píldoras. La píldora es solo para estado y conteo.
- Las barras de avance y las marcas de acento (raya de 3 px sobre una miniatura, barra activa de la navegación) son rectas, sin radio.
- Bordes de 1 px en `linea`. El estado vacío usa borde discontinuo.
- Sombras casi invisibles, derivadas de la tinta, solo en lo que flota o se alza: `sombra-reposo` (botones sólidos en reposo, pestaña activa), `sombra-alzada` (cursor encima, tarjeta desplegada), `sombra-flota` (diálogo, aviso, ventana). Separa con borde, no con sombra.
- Fondo plano `fondo` con la retícula opcional de 32 px en `reticula` (el gesto de febacode.com). Sin cielos, nubes ni vidrio.

### Botones

Cuatro variantes y ninguna más: **principal** (`acento` + `tinta`, una por vista), **sólido** (`tinta` + blanco), **contorno** (borde `linea`) y **texto** (subrayado `acento` al pasar el cursor). Alto de 36 px en la app y 44 px en portada y diálogos; peso 700; iconos de solo icono cuadrados con el mismo radio. Estados: cursor encima sube 1 px y la sombra crece (150 ms), presionado escala a 0.98 (80 ms), foco con anillo de 2 px en `acento-texto` separado 2 px, cargando con indicador sin cambiar el ancho, deshabilitado al 50 %. El detalle está en el componente Boton.

### Iconografía

- **Lucide** (`lucide-react`), trazo 1.75 en todo. Trazo 2 a 2.25 solo en palomitas y flechas de envío pequeñas.
- Tamaños: 13–14 px en filas y metadatos, 15 px dentro de botones con texto, 16 px en botones de solo icono de cabecera, 17 px en la navegación y en el botón del panel, 18 px en iconos de bloque.
- Color heredado del texto (`currentColor`): `tinta-2` o `tinta-3` en reposo, `tinta` al activarse. Un icono destacado va en un cuadro de 36–40 px con `acento-suave` y trazo `acento-texto`, o `superficie-2` y `tinta-2`.
- Íconos de solo adorno con `aria-hidden`; botones de solo icono con `aria-label`.
- La marca del producto (en Sirio, la estrella de cuatro puntas) es el único símbolo propio. No hay logo de FEBAcode en este sistema todavía: escribe "FEBAcode" en texto (peso 800) hasta tener el archivo.

### Accesibilidad

- Contraste AA en todo el texto; 3:1 en bordes de control, anillo de foco e iconos con significado.
- Foco siempre visible: `outline: 2px solid acento-texto; outline-offset: 2px`, inmediato.
- Botones y enlaces reales; `aria-label` en botones de solo icono; `aria-current="page"` en la sección activa; `aria-expanded` en lo que se despliega; regiones `role="status"` para avisos y trabajo en curso.
- Áreas de toque de al menos 36 px.
- Enlace "Saltar al contenido" como primer elemento enfocable.
- `prefers-reduced-motion`: sin desplazamiento, escala ni bucles; solo cambio de color.
- Todo se puede usar con teclado: pestañas con flechas, diálogos que atrapan y devuelven el foco, Enter para enviar y Shift+Enter para salto de línea en el compositor.

### Antes de entregar una pantalla

- Ningún color, radio ni duración escrito directo: todo sale de los tokens.
- Una sola acción principal por vista.
- El acento ocupa menos de una décima parte de la pantalla.
- Se puede usar solo con teclado.
- Cada vista con datos tiene sus estados cargando, vacía, con error y con datos.
- Probada a 390, 1024, 1280 y 1440 px.
- Componentes en tres capas: primitivos (`components/ui`, sin conocimiento del producto), de dominio (reciben datos por propiedades) y vistas (componen). Un primitivo nuevo solo se crea si este sistema lo define.


## Marco y pantallas

Dónde va cada cosa. La estructura sale de lo que promete el producto, no de la interfaz de otro: cada parte de la promesa es un lugar en la app. En Sirio: Hoy (lo que espera tu decisión), Objetivo, Contenido, Actividad y Negocio, más los hilos de conversación.

### El marco de la app

```
+-----------+--------------------------------------+----------------+
| Barra     | Encabezado de la vista               | Panel del      |
| lateral   |--------------------------------------| asistente      |
| 248 px    |                                      | (se cierra)    |
|           | Contenido de la vista                | 400 px         |
|           | (máx. 1240 px, centrado)             |                |
+-----------+--------------------------------------+----------------+
```

- Ocupa toda la ventana (`100dvh`), sin márgenes ni marcos flotantes alrededor. Solo el área central hace scroll; la barra y el panel quedan fijos.
- Fondo del área central: `fondo` con la retícula de 32 px. La barra y el panel son `superficie` a toda la altura, separados por líneas de 1 px en `linea`.
- Ancho de barra `ancho-barra` 248 px; panel `ancho-panel` 400 px.
- Vistas de configuración (Ajustes) no llevan panel: lista de secciones a la izquierda y contenido a la derecha.

#### Barra lateral, de arriba abajo

Relleno horizontal 12 px, 16 px arriba.

1. **Marca**: símbolo de 20 px + nombre (17 px, 800) en una fila de 36 px. Debajo, el **selector de espacio**: cuadrado `tinta` con la inicial, nombre del espacio y flecha.
2. **Acción de crear** ("Nuevo hilo"): botón contorno a todo el ancho, 12 px debajo.
3. **Secciones** (20 px debajo): filas de 36 px con 2 px entre ellas. La activa: `acento-suave` + barra de 3 px en `acento` a la izquierda. Contadores fuertes a la derecha.
4. **Lista reciente** (24 px debajo): rótulo `etiqueta-grupo`, filas de 32 px, punto `acento` si hay trabajo en curso, "Ver todos" en botón texto.
5. **Pie** (línea superior, 12 px de relleno): Ajustes y la persona (avatar cuadrado de 32 px, nombre 13 px 700, rol 12 px `tinta-3`).

#### Encabezado de la vista

Dentro del área central, sin fondo propio. Título 24 px a la izquierda, línea de apoyo debajo en `tinta-2` (puede llevar la marca trabajando), y a la derecha la acción de la vista seguida del botón que abre o cierra el panel. Todo alineado arriba. 28 px desde el borde superior, 24 px hasta el contenido.

#### Panel del asistente

- **Cabecera** de 56 px con línea inferior: marca (titila si trabaja), título del hilo en una línea con elipsis (14 px, 800), botones texto de historial y cerrar.
- **Conversación** con 16 px de relleno lateral, 20 px vertical y 24 px entre mensajes. Mensajes de la persona: burbuja `superficie-2`, radio `radio-tarjeta`, alineada a la derecha, máximo 86 % del ancho. Mensajes del asistente: texto sin burbuja (13.5 px, interlineado 1.625), precedido de la fila plegable "Trabajó 12 pasos · 48 s" (marca 13 px + mono). Las tarjetas de aprobación y pregunta van dentro del flujo.
- **Compositor** al pie, con línea superior y 12 px de relleno: caja con radio `radio-boton` y borde `linea`, área de texto de dos líneas, adjuntar (botón texto de icono) a la izquierda y enviar (principal de icono) a la derecha. Mientras trabaja, enviar se cambia por detener (sólido de icono). Con foco, el borde pasa a `tinta-3` y aparece el anillo.
- Vacío: marca de 26 px, "¿En qué trabajo ahora?" y sugerencias como botones texto, todo centrado.

### Rejilla del contenido

- Vista: máximo 1240 px centrado, 32 px de gutter (20 px bajo 1024 px), 64 px abajo.
- **Vista de inicio (Hoy):** franja a todo el ancho arriba (el objetivo, 24 px debajo del encabezado), luego dos columnas con 24 px de separación: **principal 2/3** (lo que necesita tu decisión) y **lateral 1/3, mínimo 264 px** (hecho reciente, esta semana, resultados), apiladas con 16 px. Las columnas se activan cuando el área central mide 760 px o más (consulta de contenedor, no de ventana); debajo, una sola columna.
- **Lista + detalle (Contenido):** pestañas arriba a la izquierda; lista de tarjetas a la izquierda (miniatura vertical 9:16 de 72 px + título + formato + fecha en mono abajo) y detalle a la derecha, 16 px entre tarjetas. La elegida usa la tarjeta seleccionada.
- **Bitácora (Actividad):** filas agrupadas por día; cada fila con la hora en mono a la izquierda, icono del tipo en cuadro, descripción y enlace al resultado. La acción en curso va primera, con fondo `acento-suave` y la marca titilando.
- **Tablas** (trabajo programado): nombre, horario en palabras, última ejecución con su estado, próxima y un interruptor al final de la fila.

### Alineación

- Todo se alinea a la izquierda: títulos, párrafos, listas, portada. Solo se centran los estados vacíos, los avisos flotantes y el vacío del panel.
- Acciones a la derecha en encabezados y pies de diálogo; a la izquierda en el pie de una tarjeta, tras el contenido.
- Filas con icono: icono y texto centrados en vertical; título + contexto en bloque, alineados arriba con el icono (`items-start`) cuando el texto tiene varias líneas.
- Un mismo elemento repetido usa los mismos rellenos y la misma posición de cada parte (etiqueta arriba, título, contexto, acciones abajo).
- Separación entre hermanos con `gap` en flex y grid, de la escala de 4 px.

### Ritmo de espaciado

| Relación | Valor |
| --- | --- |
| Icono a texto, botones entre sí | 8 px (`space-2`) |
| Etiqueta a campo, título a contexto | 2 a 6 px |
| Cabecera de tarjeta a contenido | 12 px |
| Relleno de tarjeta | 20 px (16 px compacta) |
| Tarjetas en una columna | 16 px |
| Columnas de una vista, encabezado a contenido | 24 px |
| Secciones de portada | 64 px en teléfono, 96 px en escritorio |

### La portada

Sigue el lenguaje de febacode.com. Contenido máximo 1200 px centrado, gutter 16 px (24 px desde 640 px).

1. **Navegación** fija arriba, 64 px, `superficie` con línea inferior: marca a la izquierda, enlaces en botón texto (desde 768 px) y la acción principal a la derecha.
2. **Hero** sobre `reticula-clara` con línea inferior, dos columnas desde 1024 px (texto 1fr, ventana 1.15fr, 48 px de separación), relleno 56 px (96 px en escritorio). Izquierda: antetítulo mono 12 px ("Un proyecto de FEBAcode"), titular 58/52/38 px con dos palabras subrayadas en acento, párrafo 16.5 px en `tinta-2`, dos botones de portada (principal + contorno, 12 px entre ellos) y una nota mono 11.5 px en `tinta-3`. Derecha: una ventana de la app reducida, hecha con los mismos componentes, en tarjeta marco.
3. **Cómo trabaja** sobre `fondo`: título de sección, párrafo y cuatro pasos numerados en tarjetas (01–04 en mono `acento-texto`), cuatro columnas desde 1024, dos desde 640, una en teléfono, 16 px entre ellas.
4. **Qué ves cada día**: bloques alternados texto / mini vista (dos columnas, 64 px de separación), 96 px entre bloques. Cada mini vista va en un contenedor `fondo` con radio `radio-marco` y 32 px de relleno. Antetítulo mono en `acento-texto` con el nombre de la sección de la app.
5. **Cierre** sobre `reticula-clara`: frase de 40 px (máx. 640 px de ancho) y la acción principal.
6. **Pie** con línea superior: marca + "un proyecto de FEBAcode" a la izquierda, nota mono a la derecha.

La portada no promete funciones que el producto aún no tiene.


## Movimiento

El movimiento confirma lo que hiciste y nada más. Rápido, corto y sin adornos.

### Reglas

- **Una curva para todo:** `curva` = `cubic-bezier(0.2, 0.8, 0.2, 1)`. Sale rápido y frena suave.
- **Tres duraciones:** `dur-presion` 80 ms (presionar), `dur-estado` 150 ms (cualquier cambio de estado), `dur-entrada` 200 ms (lo que aparece).
- Nada dura más de 300 ms salvo un indicador de trabajo en curso.
- Solo se animan `transform`, `opacity`, `box-shadow` y colores (`color`, `background-color`, `border-color`, `text-decoration-color`). Nunca alto, ancho ni posición de layout.
- **Sin animaciones decorativas en bucle.** La única excepción es la marca del producto mientras trabaja.
- Sin parallax, sin rebotes, sin entradas escalonadas al hacer scroll. La página está completa al cargar.

### Catálogo

| Qué | Cómo | Duración |
| --- | --- | --- |
| Botón, cursor encima | `translateY(-1px)` y sombra de `sombra-reposo` a `sombra-alzada` | 150 ms |
| Botón presionado | `translateY(0) scale(0.98)` | 80 ms |
| Botón texto, cursor encima | El subrayado de 2 px pasa de transparente a `acento` | 150 ms |
| Fila de navegación, cursor encima | Fondo a `superficie-2`, texto a `tinta` | 150 ms |
| Tarjeta enlazable, cursor encima | Sombra a `sombra-alzada`; la flecha pasa de `tinta-3` a `tinta` | 150 ms |
| Campo, cursor encima | Borde de `linea` a `tinta-3` | 150 ms |
| Pestaña activa | Fondo, color y sombra | 150 ms |
| Interruptor | El círculo se desliza 16 px; el riel cambia de color | 150 ms |
| Desplegar (tarjeta, pasos de trabajo) | La flecha gira 180°; el contenido entra con `aparece` | 150 / 200 ms |
| `aparece` | `opacity 0→1` y `translateY(4px)→0` | 200 ms |
| Diálogo, aviso flotante, mensaje nuevo, estado vacío, historial | Entran con `aparece` | 200 ms |
| `titila` (marca trabajando) | `opacity 0.55→1→0.55` y `scale(0.84→1→0.84)`, ease-in-out, infinita | 2400 ms |
| Foco con teclado | Anillo inmediato, sin transición | 0 ms |

### Respuesta inmediata

Aprobar, rechazar y archivar se reflejan en la interfaz al instante (el elemento sale de la lista, los contadores bajan) y aparece un aviso con "Deshacer". Si el servidor falla, se revierte y el aviso lo dice.

### Carga

- La carga de una vista muestra bloques `superficie-2` con los radios y alturas reales, sin brillo animado.
- Un botón que espera muestra la marca titilando en lugar del texto, sin cambiar de ancho.
- El trabajo en curso del asistente muestra "Trabajando" con la marca titilando y un cronómetro en mono que avanza cada 100 ms.

### Movimiento reducido

Con `prefers-reduced-motion: reduce`: los botones no se desplazan ni escalan, `aparece` no corre, `titila` se detiene y el scroll suave se desactiva. Los cambios de color se mantienen.


## Responsive

Escritorio primero en la app (es una herramienta de trabajo), teléfono primero en la portada (es lo que se comparte). Prueba siempre a 390, 1024, 1280 y 1440 px.

### Puntos de quiebre

| Token | Ancho | Qué cambia |
| --- | --- | --- |
| `bp-sm` | 640 px | Portada: gutter de 16 a 24 px; titulares suben (38→52, 30→36, 24→28); pasos en dos columnas |
| `bp-md` | 768 px | Portada: aparecen los enlaces de la navegación |
| `bp-lg` | 1024 px | App: debajo, la barra lateral se reduce a 64 px de iconos, el gutter de la vista baja a 20 px y el panel del asistente flota sobre el contenido. Portada: hero y bloques en dos columnas, pasos en cuatro |
| `bp-xl` | 1280 px | Portada: titular a 58 px |
| `bp-panel` | 1440 px | App: el panel del asistente se abre por omisión |
| `cq-vista` | 760 px | Consulta de contenedor del área central: columnas 2/3 + 1/3 desde aquí |

### App

- **1440 px o más:** barra (248) + vista + panel (400) abiertos a la vez.
- **1024 a 1439 px:** el panel empieza cerrado; se abre con el botón del encabezado y comparte el ancho.
- **Menos de 1024 px:** barra de iconos de 64 px (nombres en `sr-only`, contadores sobre el icono, sin lista de hilos, "Nuevo hilo" como botón de icono). El panel, al abrirse, flota fijo a la derecha con `sombra-flota`, hasta el ancho de la ventana menos la barra.
- Las columnas internas dependen del ancho del área central (consultas de contenedor), no de la ventana: abrir el panel puede pasar la vista a una columna.
- Los encabezados hacen wrap: las acciones bajan bajo el título si no caben.
- Las pestañas se desplazan en horizontal antes que partirse.
- Las barras de avance esconden los rótulos intermedios en teléfono y dejan solo el actual.

### Portada

- Un solo flujo en teléfono: texto del hero, botones y la ventana del producto debajo, a todo el ancho.
- Los bloques alternados se apilan siempre texto primero y mini vista después, sin importar el lado que ocupen en escritorio.
- Navegación fija de 64 px siempre visible; en teléfono solo marca y acción principal.
- Rellenos de sección: 56–64 px en teléfono, 96 px desde 1024 px.

### Reglas

- La página nunca hace scroll horizontal. Solo tablas y código pueden ser más anchos, dentro de su propio contenedor con scroll.
- Áreas de toque de 36 px o más en todas las anchuras.
- Textos que pueden crecer se cortan con elipsis en una línea (títulos de hilo, cabecera del panel) o hacen wrap; nunca se recortan a la mitad.


## Tokens


### Color

| Token | Valor | Uso |
| --- | --- | --- |

| `tinta` | `#1a1f36` | Texto principal y títulos, botón sólido, contador fuerte. Color del cubo y de "FEBA" en el logo. Nunca negro puro. 15.2:1 sobre `fondo`. |

| `tinta-2` | `#4c5062` | Texto de apoyo: líneas bajo el título, contexto de tarjetas, navegación inactiva. 8.0:1 sobre `superficie`. |

| `tinta-3` | `#6b7085` | Etiquetas de grupo, horas, cifras secundarias, placeholders, iconos de apoyo, interruptor apagado. 4.6:1 sobre `fondo`. |

| `linea` | `#e3e5ec` | Todos los bordes de 1 px: tarjetas, campos, botón contorno, divisiones de marco y barras de avance vacías. |

| `fondo` | `#f6f7f9` | Fondo de la app y de las bandas alternas de la portada, con la retícula opcional encima. |

| `superficie` | `#ffffff` | Tarjetas, barra lateral, panel del asistente, diálogos, navegación de la portada. Texto `tinta` encima. |

| `superficie-2` | `#eef0f4` | Zonas hundidas: fondo del grupo de pestañas, fila con el cursor encima, burbuja del mensaje de la persona, miniaturas, esqueletos de carga. |

| `acento` | `#00bfd8` | Cian del logo, acento de Sirio. Botón principal (con texto `tinta`, 7.3:1), barra del elemento activo, subrayado de titulares, segmento actual del avance, la estrella trabajando. Máximo una décima parte de la pantalla. Nunca como color de texto sobre claro (2.2:1). |

| `acento-texto` | `#00788a` | Versión oscura del acento para texto, enlaces, iconos, anillo de foco e interruptor encendido sobre fondo claro. 4.8:1 sobre `fondo`. |

| `acento-suave` | `#e0f7fa` | Fondo de la sección activa en la navegación, de la selección de texto, de iconos destacados y de avisos informativos. Texto `tinta` encima. |

| `coral` | `#f65f4c` | Coral del logo. Acento alternativo para productos que elijan coral (el sitio febacode.com). En un producto con acento cian solo aparece dentro del logo. Texto encima en `tinta` (5.2:1), nunca blanco (3.2:1). |

| `listo` | `#18794c` | Estado hecho o conectado: texto de etiqueta, punto, palomita de un aviso. 5.4:1 sobre `superficie`. Solo para estados. |

| `atencion` | `#a8641a` | Estado que espera tu aprobación: etiquetas de la cola de decisiones. Es la única zona de la pantalla que lo usa. 4.7:1 sobre `superficie`. |

| `error` | `#c8372d` | Falló, rechazar, borrar. 5.2:1 sobre `superficie`. Solo para estados y acciones destructivas. |

| `velo` | `rgba(26, 31, 54, 0.32)` | Velo detrás de un diálogo modal: `tinta` al 32 %. |

| `reticula` | `rgba(227, 229, 236, 0.6)` | Líneas de la retícula de 32 px sobre `fondo` o `superficie`: `linea` al 60 %. |


### Tipografía

| Estilo | Familia | Tamaño | Peso | Interlineado | Tracking | Uso |
| --- | --- | --- | --- | --- | --- | --- |

| `portada-titular` | sans | 58px | 800 | 1.05 | -0.035em | Titular del hero. 58 px desde 1280 px, 52 px desde 640 px, 38 px en teléfono. Dos palabras clave con `subrayado-acento`. |

| `portada-cierre` | sans | 40px | 800 | 1.2 | -0.03em | Frase de cierre antes del último botón. 30 px en teléfono. |

| `portada-seccion` | sans | 36px | 800 | 1.2 | -0.03em | Título de cada sección de la portada. 30 px en teléfono. |

| `portada-bloque` | sans | 28px | 800 | 1.2 | -0.025em | Título de un bloque alternado texto + mini vista. 24 px en teléfono. |

| `portada-paso` | sans | 17px | 800 | 1.2 | -0.02em | Título de un paso numerado en tarjeta. |

| `portada-entrada` | sans | 16.5px | 450 | 1.625 | 0 | Párrafo del hero en `tinta-2`, máximo 520 px de ancho. |

| `portada-cuerpo` | sans | 15.5px | 450 | 1.625 | 0 | Párrafos de sección en `tinta-2`, 460 a 560 px de ancho. |

| `titulo-vista` | sans | 24px | 800 | 1.2 | -0.025em | Un h1 por vista, arriba a la izquierda del área central. |

| `titulo-dialogo` | sans | 19px | 800 | 1.2 | -0.02em | Título de diálogo. |

| `titulo-marca` | sans | 17px | 800 | 1.2 | -0.02em | Nombre del producto junto a su marca en la barra lateral (18 px en la portada). |

| `titulo-destacado` | sans | 15px | 800 | 1.375 | -0.015em | Título de una tarjeta de decisión o de un estado vacío. |

| `titulo-tarjeta` | sans | 14px | 800 | 1.375 | -0.01em | Título (h2) de tarjeta y de la cabecera del panel del asistente. |

| `cuerpo` | sans | 14px | 450 | 1.5 | 0 | Tamaño base del body. |

| `cuerpo-app` | sans | 13.5px | 450 | 1.5 | 0 | Texto corrido dentro de la app: mensajes, línea de apoyo bajo el título, campos, avisos, navegación. |

| `boton-portada` | sans | 15px | 700 | 1 | 0 | Texto del botón de 44 px. |

| `boton-app` | sans | 13px | 700 | 1 | 0 | Texto del botón de 36 px y de las pestañas. |

| `secundario` | sans | 13px | 450 | 1.5 | 0 | Contexto bajo un título, filas de listas, hilos en la barra lateral. |

| `pequeno` | sans | 12.5px | 600 | 1.5 | 0 | Etiqueta de campo (`tinta-2`) y filas de trabajo del asistente. |

| `ayuda` | sans | 12px | 450 | 1.5 | 0 | Texto de ayuda bajo un campo y datos menores en `tinta-3`. |

| `etiqueta-estado` | sans | 11.5px | 700 | 1 | 0 | Texto de etiquetas y chips. |

| `cifra` | mono | 13px | 500 | 1.4 | 0 | Cifras de avance y números que importan. |

| `mono` | mono | 11.5px | 400 | 1.4 | 0 | Horas, fechas, duraciones, atajos, contadores. Cifras tabulares. |

| `etiqueta-grupo` | mono | 11px | 500 | 1.4 | 0.08em | Rótulo en mayúsculas sobre un grupo (HILOS, TEXTO DE LA PUBLICACIÓN), color `tinta-3`. |

| `eyebrow` | mono | 12px | 400 | 1.4 | 0 | Antetítulo en la portada, en `tinta-2` o `acento-texto`. |


### Espaciado

| Token | Valor | Uso |
| --- | --- | --- |

| `space-0.5` | `2px` | Separación mínima entre título y contexto; lista de navegación. |

| `space-1` | `4px` | Hueco entre pestañas y relleno del grupo de pestañas; desplazamiento de `aparece`. |

| `space-1.5` | `6px` | Etiqueta a campo, punto a texto en una etiqueta. |

| `space-2` | `8px` | Hueco por omisión entre botones y entre icono y texto. |

| `space-2.5` | `10px` | Gap entre avatar y nombre; mensajes del asistente. |

| `space-3` | `12px` | Relleno horizontal de filas de navegación y campos; gap de tarjeta compacta. |

| `space-3.5` | `14px` | Relleno horizontal del botón de app. |

| `space-4` | `16px` | Relleno de tarjeta compacta y del panel; separación entre tarjetas de una columna; gutter de la portada en teléfono. |

| `space-5` | `20px` | Relleno normal de tarjeta; relleno horizontal del botón de portada; gutter de la app bajo 1024 px. |

| `space-6` | `24px` | Relleno de diálogo; gap entre columnas de una vista y debajo del encabezado; gutter de la portada desde 640 px. |

| `space-7` | `28px` | Margen superior de una vista. |

| `space-8` | `32px` | Gutter horizontal de la vista en escritorio; paso de la retícula; gap del hero. |

| `space-10` | `40px` | Separación título de sección a contenido en la portada; relleno vertical del estado vacío. |

| `space-12` | `48px` | Gap entre columnas del hero. |

| `space-16` | `64px` | Fin de vista; relleno vertical de sección de portada en teléfono; gap entre texto y mini vista. |

| `space-24` | `96px` | Relleno vertical de sección de portada en escritorio y separación entre bloques alternos. |


### Radios

| Token | Valor | Uso |
| --- | --- | --- |

| `radio-chip` | `8px` | Chips, etiquetas tipo chip, pestaña dentro de su barra, avatar, miniaturas. |

| `radio-boton` | `14px` | Botones, campos, compositor, filas de navegación, grupo de pestañas, iconos enmarcados. La firma de FEBAcode. |

| `radio-tarjeta` | `16px` | Tarjetas, paneles, avisos flotantes, burbujas de mensaje, estado vacío. |

| `radio-marco` | `20px` | Diálogos, ventana de producto en la portada, contenedor de mini vistas. |

| `radio-full` | `9999px` | Solo etiquetas de estado con punto, contadores, puntos e interruptor. Nunca botones. |


### Sombras

| Token | Valor | Uso |
| --- | --- | --- |

| `sombra-reposo` | `0 1px 2px rgba(26, 31, 54, 0.08)` | Botón principal y sólido en reposo, pestaña activa, círculo del interruptor. |

| `sombra-alzada` | `0 2px 4px rgba(26, 31, 54, 0.06), 0 6px 16px rgba(26, 31, 54, 0.10)` | Botón con el cursor encima, tarjeta de decisión desplegada, franja enlazable con el cursor encima. |

| `sombra-flota` | `0 1px 2px rgba(26, 31, 54, 0.05), 0 12px 32px rgba(26, 31, 54, 0.08)` | Diálogos, avisos flotantes, ventana de producto en portada, panel lateral superpuesto en pantallas chicas. |


### Movimiento

| Token | Valor | Uso |
| --- | --- | --- |

| `curva` | `cubic-bezier(0.2, 0.8, 0.2, 1)` | Curva de toda transición y de la entrada `aparece`. Sale rápido y frena suave. |

| `dur-presion` | `80ms` | Botón presionado (escala 0.98). |

| `dur-estado` | `150ms` | Cambios de estado: color, borde, sombra, cursor encima, interruptor, flecha que gira. |

| `dur-entrada` | `200ms` | Lo que aparece: desvanecido con 4 px de desplazamiento. |

| `dur-titila` | `2400ms` | La única animación en bucle: la marca del producto mientras trabaja (ease-in-out, infinita). |


### Medidas del marco

| Token | Valor | Uso |
| --- | --- | --- |

| `ancho-barra` | `248px` | Barra lateral de navegación. |

| `ancho-barra-iconos` | `64px` | Barra lateral reducida a iconos, por debajo de 1024 px. |

| `ancho-panel` | `400px` | Panel del asistente a la derecha. |

| `ancho-vista` | `1240px` | Ancho máximo del contenido de una vista, centrado. |

| `ancho-portada` | `1200px` | Ancho máximo del contenido de la portada, centrado. |

| `ancho-dialogo` | `520px` | Ancho del diálogo (menos 32 px en teléfono). |

| `alto-control-app` | `36px` | Botón, campo, fila de navegación y área de toque mínima en la app. |

| `alto-control-portada` | `44px` | Botón de portada y diálogos. |

| `alto-cabecera` | `56px` | Cabecera del panel del asistente. |

| `alto-nav-portada` | `64px` | Barra de navegación de la portada, fija arriba. |

| `paso-reticula` | `32px` | Celda de la retícula de fondo. |


### Puntos de quiebre

| Token | Valor | Uso |
| --- | --- | --- |

| `bp-sm` | `640px` | Portada: el gutter pasa de 16 a 24 px y suben los tamaños de titular. |

| `bp-md` | `768px` | Portada: aparecen los enlaces de la barra de navegación. |

| `bp-lg` | `1024px` | App: debajo, la barra lateral se reduce a iconos y el panel flota. Portada: hero y bloques en dos columnas. |

| `bp-xl` | `1280px` | Portada: titular a 58 px. |

| `bp-panel` | `1440px` | App: el panel del asistente se abre por omisión. |

| `cq-vista` | `760px` | Consulta de contenedor del área central: dos columnas (2/3 + 1/3) desde aquí. |


## Componentes


### AvanceSemanas

Barra de avance segmentada: un segmento por periodo, las pasadas en `tinta`, la actual en `acento` y las que faltan en `linea`.

#### Medidas
- Compacta: 8 px de alto, segmentos flexibles con 3 px de separación, esquinas rectas. Debajo, texto mono 11 px `tinta-3` ("Semana 3 de 13").
- Completa: 12 px de alto, 6 px entre segmentos, rótulo mono bajo cada uno (S1…S13); el actual en `acento-texto` peso 500.
- Se anuncia como imagen con `aria-label` o como lista con `aria-current="step"`.

#### Cuándo
Para avance hacia una meta con periodos. Es el único uso del acento como relleno de datos.


### AvisoFlotante

Aviso breve tras una acción, centrado abajo de la pantalla, con "Deshacer" cuando aplica.

#### Qué pone quien lo usa
- `texto` que dice lo que pasó, en pasado y con el nombre del objeto ("Aprobaste «…»").
- `accion` opcional (etiqueta + función), como botón texto a la derecha.

#### Medidas y movimiento
- Fijo a 20 px del borde inferior, centrado, máximo 560 px. Radio `radio-tarjeta`, borde `linea`, `sombra-flota`, 13.5 px.
- Icono de 16 px a la izquierda: palomita en `listo` para éxito.
- Entra con `aparece`. Región `role="status"` con `aria-live="polite"`.
- Es la vía para revertir la respuesta inmediata: aprobar, rechazar y archivar se reflejan al instante y, si el servidor falla, se revierten con un aviso.


### Boton

Cuatro variantes (principal, sólido, contorno, texto), dos tamaños (app 36 px, portada 44 px) y formato de solo icono; ninguna variante más.

#### Qué pone quien lo usa
- `variante`: `principal` | `solido` | `contorno` | `texto`. Por omisión `contorno`.
- `tamano`: `app` (36 px, 13 px de texto, 14 px de relleno) o `portada` (44 px, 15 px, 20 px de relleno; también en diálogos).
- `icono` opcional a la izquierda, 15 a 17 px, trazo 1.75. `soloIcono` lo hace cuadrado (36 o 44 px) y exige `etiqueta` para `aria-label`.
- `cargando`: la estrella titilando sustituye al texto sin cambiar el ancho. `disabled`: opacidad 50 %.
- Nunca recibe clases de color ni de radio: solo variantes.

Clases: `boton boton-<variante> boton-<tamano>` + `boton-icono` / `boton-ancho`. Contenido dentro de `.boton-contenido` (gap 8 px).

#### Cuándo
| Variante | Fondo / texto | Cuándo |
| --- | --- | --- |
| Principal | `acento` / `tinta` | Una sola por vista: la acción que más importa ("Pedir una pieza", "Abrir la demo", enviar) |
| Sólido | `tinta` / `superficie` | Acciones importantes que no son la principal ("Aprobar" dentro de una tarjeta, detener) |
| Contorno | transparente, borde `linea` / `tinta` | Secundarias ("Pedir otra versión", "Pausar a Sirio", "Nuevo hilo") |
| Texto | transparente / `tinta`, subrayado `acento` de 2 px al pasar | Baja jerarquía, enlaces, iconos de cabecera, filas densas |

En un grupo, ordena de mayor a menor jerarquía de izquierda a derecha dentro de una tarjeta (Aprobar · Pedir otra versión · Descartar) y de menor a mayor en el pie de un diálogo, alineado a la derecha.

#### Estados
| Estado | Qué pasa | Duración |
| --- | --- | --- |
| Cursor encima | Sube 1 px; principal, sólido y contorno pasan a `sombra-alzada`; contorno rellena `superficie`; texto muestra el subrayado; texto-icono rellena `superficie-2` | `dur-estado` 150 ms |
| Presionado | Vuelve a 0 y escala a 0.98 | `dur-presion` 80 ms |
| Foco con teclado | Anillo de 2 px en `acento-texto`, separado 2 px | inmediato |
| Cargando | Texto oculto (visibility), indicador centrado; cursor `progress`; ignora clics | hasta terminar |
| Deshabilitado | Opacidad 0.5, sin sombra ni movimiento, cursor `not-allowed` | — |

Curva `curva` para todo. Anima solo `transform`, `box-shadow`, `opacity` y colores. Con `prefers-reduced-motion` no hay desplazamiento ni escala.

#### No
- No uses píldoras (radio completo) en botones: radio `radio-boton` 14 px.
- No pongas texto blanco sobre `acento`.
- No pongas dos botones principales en la misma vista.


### Campo

Campo de texto y área de texto con su etiqueta visible arriba y ayuda opcional abajo; radio `radio-boton` y borde `linea`.

#### Qué pone quien lo usa
- `etiqueta` obligatoria (12.5 px, peso 600, `tinta-2`, 6 px encima del campo). `ocultarEtiqueta` la deja solo para lectores de pantalla.
- `ayuda` opcional (12 px, `tinta-3`, 6 px debajo), enlazada con `aria-describedby`.
- Input: 36 px de alto, 12 px de relleno horizontal, 13.5 px. Área de texto: 8 px de relleno vertical, interlineado 1.625, redimensionable en vertical.

#### Estados
- Cursor encima: el borde pasa a `tinta-3` (150 ms).
- Foco: anillo de 2 px `acento-texto` separado 2 px.
- Deshabilitado: opacidad 0.5.
- Placeholder en `tinta-3`. El placeholder nunca sustituye a la etiqueta.
- Error: mensaje en `error` en lugar de la ayuda, diciendo qué pasó y qué hacer.


### Dialogo

Diálogo modal con el `<dialog>` nativo: 520 px de ancho, radio `radio-marco` (20 px), `sombra-flota` y velo `velo` detrás.

#### Qué pone quien lo usa
- `titulo` (19 px, peso 800), `descripcion` opcional (13.5 px, `tinta-2`, 4 px debajo), `children` (20 px debajo de la cabecera) y `acciones`.
- `acciones` va en el pie, alineado a la derecha con 8 px entre botones, de menor a mayor jerarquía (Cancelar en texto, luego la acción principal).
- Cerrar: botón texto de solo icono arriba a la derecha, con `aria-label`.

#### Comportamiento
- Entra con `aparece` (200 ms). Atrapa el foco, cierra con Escape o con clic en el velo, y devuelve el foco a quien lo abrió.
- Relleno 24 px. Ancho `min(520px, 100vw - 32px)`.


### EncabezadoVista

Encabezado de cada vista, sin fondo propio: título a la izquierda, línea de apoyo debajo y acciones a la derecha, alineadas arriba.

#### Medidas
- Contenedor de la vista: máximo `ancho-vista` 1240 px centrado, relleno 28 px arriba, 32 px a los lados (20 px bajo 1024 px), 64 px abajo.
- Título h1 24 px peso 800, tracking -0.025em. Apoyo 13.5 px `tinta-2`, 4 px debajo; puede llevar la estrella a la izquierda con 8 px.
- Acciones: gap 8 px; primero la acción de la vista (principal o contorno) y al final el botón contorno de solo icono que abre o cierra el panel del asistente.
- 24 px entre el encabezado y el contenido. Si no cabe, las acciones bajan a otra línea (wrap, gap 12 × 24 px).


### EstadoVacio

Estado vacío: dice qué pasa y qué hacer después, no solo que no hay nada.

#### Qué pone quien lo usa
- `titulo` (15 px, peso 800), `texto` (13 px, `tinta-2`, máximo 360 px), `accion` opcional (un botón contorno o texto) e `icono` opcional (por omisión la marca del producto).
- Tarjeta con borde discontinuo `linea`, fondo `superficie`, todo centrado, relleno 40 × 24 px. Icono en cuadro de 40 px `superficie-2` con radio de botón.

#### Regla
Toda vista con datos define cuatro estados: cargando (bloques `superficie-2` con los radios reales, sin animación), vacía (este componente), con error (qué pasó y qué hacer) y con datos.


### Estrella

La marca del producto (en Sirio, una estrella de cuatro puntas) que también es el indicador de trabajo: en reposo es `tinta`; cuando el producto trabaja pasa a `acento` y titila.

#### Qué pone quien lo usa
- `tamano` en px (13 a 26 según contexto: 13–15 en filas, 18–20 en cabeceras y marca, 26 en estados vacíos del asistente).
- `trabajando`: color `acento` + animación `titila` (2400 ms, ease-in-out, infinita, opacidad 0.55→1 y escala 0.84→1).
- `etiqueta` opcional: si se da, se anuncia como imagen ("Sirio está trabajando"); si no, es decorativa (`aria-hidden`).

#### Reglas
- Es la ÚNICA animación en bucle de la interfaz. Con `prefers-reduced-motion` se queda quieta.
- También es el indicador de carga dentro de un botón.
- Cada producto FEBAcode define su propia marca con la misma regla: forma simple, `tinta` en reposo, acento cuando trabaja.


### Etiqueta

Píldora de estado con punto, chip de tipo con radio de 8 px y contador numérico; los colores de estado solo se usan aquí y nunca como decoración.

#### Qué pone quien lo usa
- `tono`: `neutro` (texto `tinta-2`, punto `tinta-3`), `acento` (`acento-texto`, punto `acento`), `listo`, `atencion`, `error`.
- `forma`: `estado` (radio completo, con punto de 6 px) o `chip` (radio `radio-chip`, sin punto, admite icono).
- Medidas: 24 px de alto, 8 px de relleno, gap 6 px, borde `linea`, fondo `superficie`, texto 11.5 px peso 700.

#### Contador
Píldora de 20 px de alto, mínimo 20 de ancho, cifras en DM Mono 11 px. `neutro`: `superficie-2` con `tinta-2`. `fuerte`: `tinta` con `superficie`, para llamar la atención sin usar un color de estado (cosas por decidir en la navegación). Lleva `aria-label` ("5 por decidir").

#### Cuándo
- Estado de un paso o pieza: forma `estado`.
- Tipo de una tarjeta ("Aprobar pieza", "Solo tú puedes"): forma `chip`, tono `atencion` solo en la cola de decisiones.
- Canal o formato: chip `neutro`.

#### No
- El color de estado va en el texto y el punto; el fondo siempre es `superficie`. Nunca rellenos de color.


### Interruptor

Interruptor de encendido y apagado: riel de 36 × 20 px y círculo blanco de 16 px, dentro de un área de toque de 36 px de alto.

#### Qué pone quien lo usa
- `activo`, `onCambio`, `etiqueta` (obligatoria, va a `aria-label`), `deshabilitado`.
- Es un `button` con `role="switch"` y `aria-checked`.

#### Estados
- Apagado: riel `tinta-3`. Encendido: riel `acento-texto` (no `acento`: el cian puro no llega a 3:1 contra el blanco).
- El círculo se desliza 16 px con `dur-estado` y `curva`.
- Deshabilitado: opacidad 0.5.

#### Cuándo
Para algo que se aplica de inmediato (pausar una tarea programada, una preferencia). Si el cambio necesita guardar, usa una casilla y un botón.


### NavegacionLateral

Barra lateral de la app: 248 px, superficie blanca a toda la altura con línea derecha de 1 px; marca, selector de espacio, acción de crear, secciones, lista reciente y pie con ajustes y persona.

#### Elementos
- Sección (`nav-item`): 36 px de alto, relleno 12 px, gap 12 px, icono 17 px, 13.5 px peso 700, radio de botón. Inactiva `tinta-2`; cursor encima `superficie-2` + `tinta`; activa `acento-suave` + `tinta` + barra vertical de 3 px en `acento` pegada a la izquierda (8 px arriba y abajo). Contador fuerte a la derecha.
- Hilo reciente (`nav-hilo`): 32 px, 13 px peso normal, una línea con elipsis, punto de 6 px en `acento` si el asistente trabaja en él. El abierto: `superficie-2` + peso 700.
- Rótulo de grupo: `etiqueta-grupo` (HILOS), 20 px arriba, 8 px abajo.
- Pie: separado por línea superior; Ajustes como sección y la persona con avatar cuadrado de 32 px (radio chip, `superficie-2`, iniciales 11.5 px peso 800).

#### Responsive
Por debajo de 1024 px se reduce a 64 px: solo iconos centrados, nombres en `sr-only`, contador encima del icono, sin lista de hilos.


### Pestanas

Grupo de pestañas segmentado: barra `superficie-2` con radio de botón y la pestaña activa como superficie blanca con radio de chip; nunca píldoras.

#### Qué pone quien lo usa
- `opciones`: valor, etiqueta y `contador` opcional (DM Mono 11 px en `tinta-3`).
- `valor` activo y `onCambio`. El valor vive en la URL para que se pueda compartir.
- Medidas: grupo con 4 px de relleno y 4 px entre pestañas; pestaña de 32 px de alto, 12 px de relleno, 13 px peso 700.

#### Estados
- Inactiva: texto `tinta-2`, pasa a `tinta` con el cursor encima.
- Activa: fondo `superficie`, texto `tinta`, `sombra-reposo`.
- Teclado: flechas izquierda y derecha, Inicio y Fin (patrón ARIA tabs, `tabindex` solo en la activa).

#### Cuándo
Para alternar vistas del mismo contenido (Por aprobar / Aprobado, Bitácora / Trabajo programado, Ficha / Memoria). Se colocan arriba a la izquierda del contenido, bajo el encabezado de la vista. Si el ancho no alcanza, el grupo se desplaza en horizontal.


### Tarjeta

Superficie blanca con borde de 1 px en `linea` y radio `radio-tarjeta` (16 px): el contenedor de todo bloque de contenido.

#### Qué pone quien lo usa
- `variante`: `normal`, `hundida` (`superficie-2` sin borde visible, para zonas dentro de otra tarjeta), `seleccionada` (borde `acento` + `sombra-reposo`), `flotante` (`sombra-flota`), `marco` (radio `radio-marco` 20 px + `sombra-flota`).
- `relleno`: `normal` 20 px, `compacto` 16 px, `ninguno` (la cabecera se queda en 20/14 px).
- `titulo` (h2, 14 px peso 800, tracking -0.01em) y `extra` a la derecha del título (contador, "Ver todo" en botón texto), alineados al centro con 12 px de separación; 12 px debajo de la cabecera.
- Solo clases de disposición (márgenes, rejilla, alto). Nunca color ni radio.

#### Cuándo
- Usa borde, no sombra, para separar. La sombra es solo para lo que flota o se alza (tarjeta de decisión desplegada pasa a `sombra-alzada`).
- No anides tarjetas normales; dentro de una tarjeta usa la variante hundida.
