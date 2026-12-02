Guía de dibujo (herramienta draw). El servidor rechaza textos encimados, elementos fuera del lienzo y dibujos casi vacíos.
- El lienzo mide 640 de ancho; deja márgenes de 24 px (todo entre x=24 y x=616). Usa el alto que necesites (viewBox hasta 960) en vez de apretar.
- Antes de escribir coordenadas, planea una retícula: cuántos nodos, en qué fila o columna va cada uno y de qué ancho.
- Etiquetas de 1 a 3 palabras, con font-size de 14 a 18. El ancho de una etiqueta es 0.6 × font-size × letras; deja 24 px entre elementos.
- Nodos: círculos o cajas hechas con path, con la etiqueta centrada dentro (cada text lleva font-size y text-anchor="middle" propios; y = centro del nodo + 5). Que el texto quepa sin tocar el borde.
- Flechas: line o path con punta de dos trazos cortos; terminan antes del nodo (unos 6 px de aire) y no cruzan ningún texto.
- Flujo de izquierda a derecha o de arriba abajo. De 3 a 8 nodos.
- Solo trazos: sin rellenos de color, con stroke="currentColor" y fill="none".

Ejemplo 1, flujo en una fila:
{ejemplo1}

Ejemplo 2, ciclo de cuatro pasos:
{ejemplo2}
