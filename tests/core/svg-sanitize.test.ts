import { describe, expect, it } from "vitest";
import { drawableElements, sanitizeSvg } from "../../src/core/svg-sanitize";

const NS = 'xmlns="http://www.w3.org/2000/svg"';
const KEEP = '<path d="M0 0 L10 10"/>';

type Vector = { name: string; input: string; forbidden: string[] };

const HOSTILE: Vector[] = [
  {
    name: "script",
    input: `<svg ${NS} viewBox="0 0 640 100">${KEEP}<script>alert(1)</script></svg>`,
    forbidden: ["<script", "alert"],
  },
  {
    name: "onload en g",
    input: `<svg ${NS} viewBox="0 0 640 100"><g onload="alert(1)">${KEEP}</g></svg>`,
    forbidden: ["onload", "alert"],
  },
  {
    name: "onclick en circle",
    input: `<svg ${NS} viewBox="0 0 640 100">${KEEP}<circle r="5" onclick="alert(1)"/></svg>`,
    forbidden: ["onclick", "alert"],
  },
  {
    name: "foreignObject con html",
    input: `<svg ${NS} viewBox="0 0 640 100">${KEEP}<foreignObject><div xmlns="http://www.w3.org/1999/xhtml"><img src="x" onerror="alert(1)"/></div></foreignObject></svg>`,
    forbidden: ["foreignobject", "onerror", "<div", "<img", "alert"],
  },
  {
    name: "a con javascript",
    input: `<svg ${NS} viewBox="0 0 640 100">${KEEP}<a href="javascript:alert(1)"><path d="M5 5"/></a></svg>`,
    forbidden: ["<a", "javascript:", "href", "alert"],
  },
  {
    name: "use href",
    input: `<svg ${NS} viewBox="0 0 640 100">${KEEP}<use href="#x"/></svg>`,
    forbidden: ["<use", "href"],
  },
  {
    name: "image con data uri",
    input: `<svg ${NS} viewBox="0 0 640 100">${KEEP}<image href="data:image/svg+xml;base64,PHN2Zz4="/></svg>`,
    forbidden: ["<image", "href", "data:"],
  },
  {
    name: "style element",
    input: `<svg ${NS} viewBox="0 0 640 100"><style>path{fill:red}</style>${KEEP}</svg>`,
    forbidden: ["<style", "fill:red"],
  },
  {
    name: "style attribute",
    input: `<svg ${NS} viewBox="0 0 640 100"><path d="M0 0 L10 10" style="fill:red"/></svg>`,
    forbidden: ["style=", "fill:red"],
  },
  {
    name: "animate",
    input: `<svg ${NS} viewBox="0 0 640 100">${KEEP}<animate attributeName="href" values="javascript:alert(1)"/></svg>`,
    forbidden: ["<animate", "javascript:"],
  },
  {
    name: "set",
    input: `<svg ${NS} viewBox="0 0 640 100">${KEEP}<set attributeName="href" to="javascript:alert(1)"/></svg>`,
    forbidden: ["<set", "javascript:"],
  },
  {
    name: "xlink:href en path",
    input: `<svg ${NS} viewBox="0 0 640 100"><path xmlns:xlink="http://www.w3.org/1999/xlink" xlink:href="javascript:alert(1)" d="M2 2"/></svg>`,
    forbidden: ["xlink", "javascript:"],
  },
  {
    name: "href en path",
    input: `<svg ${NS} viewBox="0 0 640 100"><path d="M2 2" href="javascript:alert(1)"/></svg>`,
    forbidden: ["href", "javascript:"],
  },
  {
    name: "iframe",
    input: `<svg ${NS} viewBox="0 0 640 100">${KEEP}<iframe src="javascript:alert(1)"></iframe></svg>`,
    forbidden: ["<iframe", "javascript:"],
  },
  {
    name: "entidad numerica en texto",
    input: `<svg ${NS} viewBox="0 0 640 100">${KEEP}<text x="0" y="10">&#60;script&#62;alert(1)&#60;/script&#62;</text></svg>`,
    forbidden: ["<script"],
  },
  {
    name: "entidad XML en DOCTYPE",
    input: `<?xml version="1.0"?><!DOCTYPE svg [<!ENTITY x "<script>alert(1)</script>">]><svg ${NS} viewBox="0 0 640 100">${KEEP}<text x="0" y="10">&x;</text></svg>`,
    forbidden: ["<script", "alert"],
  },
  {
    name: "comentario con codigo",
    input: `<svg ${NS} viewBox="0 0 640 100"><!-- <script>alert(1)</script> -->${KEEP}</svg>`,
    forbidden: ["<script", "alert"],
  },
  {
    name: "atributo on* con entidad",
    input: `<svg ${NS} viewBox="0 0 640 100"><path d="M0 0 L10 10" onclick="&#97;lert(1)"/></svg>`,
    forbidden: ["onclick", "alert"],
  },
];

function svgOf(input: string): string {
  const result = sanitizeSvg(input);
  if (!result.ok) throw new Error(`se esperaba ok, llegó ${result.code}`);
  return result.svg;
}

describe("sanitizeSvg: vectores hostiles", () => {
  it.each(HOSTILE)("elimina $name y conserva el dibujo", ({ input, forbidden }) => {
    const result = sanitizeSvg(input);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const lowered = result.svg.toLowerCase();
    for (const marker of forbidden) {
      expect(lowered).not.toContain(marker.toLowerCase());
    }
    expect(result.svg).toContain("<path");
  });
});

describe("sanitizeSvg: allowlist de atributos y colores", () => {
  it("cambia stroke de color libre a currentColor", () => {
    const svg = svgOf(`<svg ${NS} viewBox="0 0 640 100"><path d="M0 0" stroke="red"/></svg>`);
    expect(svg).toContain('stroke="currentColor"');
    expect(svg).not.toContain('stroke="red"');
  });

  it("conserva stroke con var(--maca-ink-2)", () => {
    const svg = svgOf(
      `<svg ${NS} viewBox="0 0 640 100"><path d="M0 0" stroke="var(--maca-ink-2)"/></svg>`,
    );
    expect(svg).toContain('stroke="var(--maca-ink-2)"');
  });

  it("cambia fill distinto de none a none en path", () => {
    const svg = svgOf(`<svg ${NS} viewBox="0 0 640 100"><path d="M0 0" fill="black"/></svg>`);
    expect(svg).toContain('fill="none"');
    expect(svg).not.toContain('fill="black"');
  });

  it("conserva currentColor como fill en text", () => {
    const svg = svgOf(
      `<svg ${NS} viewBox="0 0 640 100"><text x="0" y="10" fill="currentColor">a</text></svg>`,
    );
    expect(svg).toContain('fill="currentColor"');
  });

  it("cambia fill libre en text a currentColor", () => {
    const svg = svgOf(
      `<svg ${NS} viewBox="0 0 640 100"><text x="0" y="10" fill="black">a</text></svg>`,
    );
    expect(svg).toContain('fill="currentColor"');
    expect(svg).not.toContain('fill="black"');
  });
});

describe("sanitizeSvg: viewBox y altura", () => {
  it("reescribe viewBox a 0 0 640 H con H de la altura de origen y quita width/height", () => {
    const svg = svgOf(
      `<svg ${NS} width="800" height="500" viewBox="0 0 800 500">${KEEP}</svg>`,
    );
    const root = svg.match(/^<svg[^>]*>/)?.[0] ?? "";
    expect(root).toContain('viewBox="0 0 640 500"');
    expect(root).not.toMatch(/\swidth=/);
    expect(root).not.toMatch(/\sheight=/);
  });

  it("recorta H a 960 cuando la altura de origen excede el máximo", () => {
    const result = sanitizeSvg(
      `<svg ${NS} width="640" height="2000">${KEEP}</svg>`,
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.height).toBe(960);
    expect(result.svg).toContain('viewBox="0 0 640 960"');
  });

  it("sube H a 1 cuando la altura de origen es cero", () => {
    const result = sanitizeSvg(`<svg ${NS} viewBox="0 0 640 0">${KEEP}</svg>`);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.height).toBe(1);
    expect(result.svg).toContain('viewBox="0 0 640 1"');
  });
});

describe("sanitizeSvg: errores", () => {
  it("devuelve empty_drawing cuando no queda ningún elemento dibujable", () => {
    expect(sanitizeSvg(`<svg ${NS} viewBox="0 0 640 100"><g></g></svg>`)).toEqual({
      ok: false,
      code: "empty_drawing",
    });
  });

  it("devuelve empty_drawing cuando solo quedaba un script", () => {
    expect(
      sanitizeSvg(`<svg ${NS} viewBox="0 0 640 100"><script>alert(1)</script></svg>`),
    ).toEqual({ ok: false, code: "empty_drawing" });
  });

  it.each([
    ["texto plano", "hola mundo"],
    ["cadena vacía", ""],
    ["html que no es svg", "<div>x</div>"],
    ["elemento dibujable sin svg raíz", '<path d="M0 0"/>'],
  ])("devuelve invalid_svg para %s", (_name, input) => {
    expect(sanitizeSvg(input)).toEqual({ ok: false, code: "invalid_svg" });
  });
});

describe("sanitizeSvg: idempotencia", () => {
  const okCorpus = [
    ...HOSTILE.map((vector) => vector.input),
    `<svg ${NS} width="800" height="500" viewBox="0 0 800 500"><g stroke="red" fill="black"><path d="M0 0" stroke="var(--maca-ink)"/><text x="1" y="2" fill="currentColor">Hola &amp; adiós</text></g></svg>`,
  ];

  it.each(okCorpus)("sanitize(sanitize(x).svg).svg === sanitize(x).svg", (input) => {
    const once = sanitizeSvg(input);
    expect(once.ok).toBe(true);
    if (!once.ok) return;
    const twice = sanitizeSvg(once.svg);
    expect(twice).toEqual(once);
  });
});

describe("drawableElements", () => {
  it("lista los elementos dibujables en orden de documento, uno por cadena", () => {
    const sanitized = svgOf(
      `<svg ${NS} viewBox="0 0 640 100"><g><path d="M0 0"/><text x="1" y="2">hola</text></g><circle r="1" cx="3" cy="4"/><svg><line x1="0" y1="0" x2="5" y2="5"/></svg></svg>`,
    );
    const elements = drawableElements(sanitized);
    expect(elements).toHaveLength(4);
    expect(elements[0]).toMatch(/^<path/);
    expect(elements[1]).toMatch(/^<text/);
    expect(elements[1]).toContain("hola");
    expect(elements[2]).toMatch(/^<circle/);
    expect(elements[3]).toMatch(/^<line/);
  });

  it("coincide con elementCount de sanitizeSvg", () => {
    const input = `<svg ${NS} viewBox="0 0 640 100"><g><path d="M0 0"/><polyline points="0,0 1,1"/></g></svg>`;
    const result = sanitizeSvg(input);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.elementCount).toBe(2);
    expect(drawableElements(result.svg)).toHaveLength(result.elementCount);
  });
});

describe("sanitizeSvg: herencia de atributos", () => {
  const input = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 200" font-size="14" text-anchor="middle" stroke="currentColor"><g font-size="18"><text x="10" y="20">Hola</text><text x="10" y="40" font-size="12">Pie</text></g><circle cx="5" cy="5" r="2"/></svg>`;

  it("baja a cada dibujable los atributos heredables; el más cercano gana", () => {
    const result = sanitizeSvg(input);
    if (!result.ok) throw new Error(result.code);
    const [hola, pie, circle] = drawableElements(result.svg);
    expect(hola).toContain('font-size="18"');
    expect(hola).toContain('text-anchor="middle"');
    expect(pie).toContain('font-size="12"');
    expect(pie).not.toContain('font-size="18"');
    expect(circle).toContain('stroke="currentColor"');
  });

  it("el SVG guardado también trae los atributos en cada texto", () => {
    const result = sanitizeSvg(input);
    if (!result.ok) throw new Error(result.code);
    expect(result.svg).toMatch(/<text[^>]*font-size="18"[^>]*>Hola/);
    expect(result.svg).toMatch(/<text[^>]*text-anchor="middle"[^>]*>Hola/);
  });
});
