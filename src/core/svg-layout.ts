import { parseSanitizedSvg } from "./svg-sanitize";

export type Box = { x: number; y: number; width: number; height: number };

export type LayoutIssue =
  | { code: "text_overlap"; texts: [string, string] }
  | { code: "out_of_bounds"; element: string; box: Box }
  | { code: "text_over_stroke"; text: string; element: string }
  | { code: "too_sparse"; drawables: number };

type Anchor = "start" | "middle" | "end";
type Point = { x: number; y: number };
type Segment = [Point, Point];
type Label = { content: string; box: Box };
type Circle = { cx: number; cy: number; r: number };
type Shape = { name: string; box: Box | null; segments: Segment[]; circle: Circle | null };

const WIDTH = 640;
const MARGIN = 24;
const BOUNDS_TOLERANCE = 2;
const OVERLAP_SHRINK = 1;
const STROKE_SHRINK = 3;
const MIN_DRAWABLES = 4;
const DEFAULT_FONT_SIZE = 16;
const CHAR_WIDTH = 0.58;
const ARITY: Record<string, number> = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2 };
const NUMBER = /-?\d*\.?\d+(?:e[-+]?\d+)?/gi;

export function textBox(x: number, y: number, content: string, fontSize: number, anchor: Anchor): Box {
  const width = CHAR_WIDTH * fontSize * [...content].length;
  const left = anchor === "middle" ? x - width / 2 : anchor === "end" ? x - width : x;
  return { x: left, y: y - 0.8 * fontSize, width, height: fontSize };
}

function num(element: Element, name: string, fallback = 0): number {
  const value = Number.parseFloat(element.getAttribute(name) ?? "");
  return Number.isFinite(value) ? value : fallback;
}

function numbersIn(text: string): number[] {
  return (text.match(NUMBER) ?? []).map(Number);
}

function boxOf(points: Point[]): Box | null {
  if (points.length === 0) return null;
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}

function parsePoints(value: string): Point[] {
  const numbers = numbersIn(value);
  const points: Point[] = [];
  for (let i = 0; i + 1 < numbers.length; i += 2) points.push({ x: numbers[i] as number, y: numbers[i + 1] as number });
  return points;
}

function pathPoints(d: string): Point[] {
  const points: Point[] = [];
  let cur: Point | null = null;
  for (const [, command = "", args = ""] of d.matchAll(/([a-zA-Z])([^a-zA-Z]*)/g)) {
    const upper = command.toUpperCase();
    const arity = ARITY[upper];
    if (command !== upper || arity === undefined) {
      cur = null;
      continue;
    }
    const values = numbersIn(args);
    for (let i = 0; i + arity <= values.length; i += arity) {
      const chunk = values.slice(i, i + arity);
      if (upper === "H" || upper === "V") {
        if (!cur) continue;
        cur = upper === "H" ? { x: chunk[0] as number, y: cur.y } : { x: cur.x, y: chunk[0] as number };
        points.push(cur);
        continue;
      }
      for (let k = 0; k + 1 < chunk.length; k += 2) points.push({ x: chunk[k] as number, y: chunk[k + 1] as number });
      cur = { x: chunk[chunk.length - 2] as number, y: chunk[chunk.length - 1] as number };
    }
  }
  return points;
}

function consecutive(points: Point[]): Segment[] {
  return points.slice(1).map((p, i): Segment => [points[i] as Point, p]);
}

function labelOf(element: Element): Label | null {
  const content = (element.textContent ?? "").trim();
  if (content === "") return null;
  const fontSize = Number.parseFloat(element.getAttribute("font-size") ?? "") || DEFAULT_FONT_SIZE;
  const anchorAttr = element.getAttribute("text-anchor");
  const anchor: Anchor = anchorAttr === "middle" || anchorAttr === "end" ? anchorAttr : "start";
  return { content, box: textBox(num(element, "x"), num(element, "y"), content, fontSize, anchor) };
}

function shapeOf(element: Element, label: Label | null): Shape | null {
  switch (element.nodeName) {
    case "text":
      return label ? { name: `text "${label.content}"`, box: label.box, segments: [], circle: null } : null;
    case "line": {
      const a = { x: num(element, "x1"), y: num(element, "y1") };
      const b = { x: num(element, "x2"), y: num(element, "y2") };
      return { name: "line", box: boxOf([a, b]), segments: [[a, b]], circle: null };
    }
    case "polyline": {
      const points = parsePoints(element.getAttribute("points") ?? "");
      return { name: "polyline", box: boxOf(points), segments: consecutive(points), circle: null };
    }
    case "circle": {
      const circle = { cx: num(element, "cx"), cy: num(element, "cy"), r: num(element, "r") };
      const box = { x: circle.cx - circle.r, y: circle.cy - circle.r, width: 2 * circle.r, height: 2 * circle.r };
      return { name: "circle", box, segments: [], circle };
    }
    case "path":
      return { name: "path", box: boxOf(pathPoints(element.getAttribute("d") ?? "")), segments: [], circle: null };
    default:
      return null;
  }
}

function shrink(box: Box, by: number): Box {
  return { x: box.x + by, y: box.y + by, width: box.width - 2 * by, height: box.height - 2 * by };
}

function intersects(a: Box, b: Box): boolean {
  const overlapX = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const overlapY = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  return overlapX > 0 && overlapY > 0;
}

function inside(p: Point, box: Box): boolean {
  return p.x >= box.x && p.x <= box.x + box.width && p.y >= box.y && p.y <= box.y + box.height;
}

function cross(o: Point, a: Point, b: Point): number {
  return (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
}

function segmentsCross(a: Segment, b: Segment): boolean {
  const d1 = cross(b[0], b[1], a[0]);
  const d2 = cross(b[0], b[1], a[1]);
  const d3 = cross(a[0], a[1], b[0]);
  const d4 = cross(a[0], a[1], b[1]);
  return d1 * d2 < 0 && d3 * d4 < 0;
}

function segmentHitsBox(segment: Segment, box: Box): boolean {
  if (inside(segment[0], box) || inside(segment[1], box)) return true;
  const { x, y, width, height } = box;
  const corners: Point[] = [
    { x, y },
    { x: x + width, y },
    { x: x + width, y: y + height },
    { x, y: y + height },
  ];
  return corners.some((corner, i) => segmentsCross(segment, [corner, corners[(i + 1) % 4] as Point]));
}

function circleOutlineHitsBox(circle: Circle, box: Box): boolean {
  const nearX = Math.max(box.x, Math.min(circle.cx, box.x + box.width));
  const nearY = Math.max(box.y, Math.min(circle.cy, box.y + box.height));
  const farX = Math.max(Math.abs(box.x - circle.cx), Math.abs(box.x + box.width - circle.cx));
  const farY = Math.max(Math.abs(box.y - circle.cy), Math.abs(box.y + box.height - circle.cy));
  return Math.hypot(nearX - circle.cx, nearY - circle.cy) <= circle.r && circle.r <= Math.hypot(farX, farY);
}

function sticksOutX(box: Box): boolean {
  return box.x < -BOUNDS_TOLERANCE || box.x + box.width > WIDTH + BOUNDS_TOLERANCE;
}

function outOfBounds(box: Box, height: number): boolean {
  return sticksOutX(box) || box.y < -BOUNDS_TOLERANCE || box.y + box.height > height + BOUNDS_TOLERANCE;
}

/** Revisa un SVG ya sanitizado: textos encimados, elementos fuera del lienzo, trazos sobre textos y dibujos casi vacíos. */
export function checkLayout(sanitizedSvg: string): LayoutIssue[] {
  const parsed = parseSanitizedSvg(sanitizedSvg);
  if (!parsed) return [];
  const issues: LayoutIssue[] = [];
  const shapes: Shape[] = [];
  const labels: Label[] = [];

  for (const element of parsed.drawables) {
    const label = element.nodeName === "text" ? labelOf(element) : null;
    if (label) labels.push(label);
    const shape = shapeOf(element, label);
    if (shape) shapes.push(shape);
  }

  if (parsed.drawables.length < MIN_DRAWABLES) issues.push({ code: "too_sparse", drawables: parsed.drawables.length });

  labels.forEach((a, i) => {
    for (const b of labels.slice(i + 1)) {
      if (intersects(shrink(a.box, OVERLAP_SHRINK), shrink(b.box, OVERLAP_SHRINK))) {
        issues.push({ code: "text_overlap", texts: [a.content, b.content] });
      }
    }
  });

  for (const shape of shapes) {
    if (shape.box && outOfBounds(shape.box, parsed.height)) {
      issues.push({ code: "out_of_bounds", element: shape.name, box: shape.box });
    }
  }

  for (const label of labels) {
    const target = shrink(label.box, STROKE_SHRINK);
    if (target.width <= 0 || target.height <= 0) continue;
    for (const shape of shapes) {
      const hit =
        shape.segments.some((segment) => segmentHitsBox(segment, target)) ||
        (shape.circle !== null && circleOutlineHitsBox(shape.circle, target));
      if (hit) issues.push({ code: "text_over_stroke", text: label.content, element: shape.name });
    }
  }

  return issues;
}

function feedbackFor(issue: LayoutIssue): string {
  switch (issue.code) {
    case "text_overlap":
      return `"${issue.texts[0]}" y "${issue.texts[1]}" se enciman. Sepáralos al menos 24 px o acorta las etiquetas.`;
    case "out_of_bounds": {
      const { box } = issue;
      const quoted = /^text "(.*)"$/s.exec(issue.element);
      const subject = quoted ? `"${quoted[1]}"` : `El elemento ${issue.element}`;
      if (sticksOutX(box)) {
        return `${subject} se sale del lienzo (x de ${Math.round(box.x)} a ${Math.round(box.x + box.width)}, el ancho es ${WIDTH}). Muévelo dentro de ${MARGIN}–${WIDTH - MARGIN}.`;
      }
      return `${subject} se sale del lienzo (y de ${Math.round(box.y)} a ${Math.round(box.y + box.height)}). Muévelo dentro del alto del viewBox o aumenta ese alto (máximo 960).`;
    }
    case "text_over_stroke": {
      const what = issue.element === "circle" ? "El círculo" : issue.element === "polyline" ? "La polilínea" : "La línea";
      return `${what} cruza el texto "${issue.text}". Mueve la etiqueta fuera del trazo o termina la línea antes.`;
    }
    case "too_sparse":
      return `El dibujo tiene solo ${issue.drawables} elementos. Un diagrama útil muestra al menos los pasos y cómo se conectan.`;
  }
}

/** Una línea en español por problema, con coordenadas redondeadas y qué hacer. */
export function layoutFeedback(issues: readonly LayoutIssue[]): string {
  return issues.map(feedbackFor).join("\n");
}
