import type { Anchor, Range } from "./schemas";

export type { Range } from "./schemas";
export type ResolveMethod = "exact" | "context" | "fuzzy";
export type Resolution = { range: Range; method: ResolveMethod; score: number } | null;

export type QuoteLookup =
  | { ok: true; range: Range }
  | { ok: false; code: "quote_not_found" }
  | { ok: false; code: "quote_ambiguous"; count: number };

const CONTEXT_LENGTH = 32;
const CONTEXT_MIN_SIMILARITY = 0.5;
const FUZZY_MIN_SIMILARITY = 0.75;
const FUZZY_MIN_EXACT_LENGTH = 8;
const FUZZY_MAX_TEXT_LENGTH = 200_000;
const FUZZY_LENGTH_TOLERANCE = 0.25;

function occurrences(text: string, needle: string): number[] {
  const found: number[] = [];
  if (needle.length === 0) return found;
  let index = text.indexOf(needle);
  while (index !== -1) {
    found.push(index);
    index = text.indexOf(needle, index + 1);
  }
  return found;
}

function isHighSurrogate(code: number): boolean {
  return code >= 0xd800 && code <= 0xdbff;
}

function isLowSurrogate(code: number): boolean {
  return code >= 0xdc00 && code <= 0xdfff;
}

export function findUniqueQuote(text: string, quote: string): QuoteLookup {
  const found = occurrences(text, quote);
  if (found.length === 0) return { ok: false, code: "quote_not_found" };
  if (found.length > 1) return { ok: false, code: "quote_ambiguous", count: found.length };
  const from = found[0] as number;
  return { ok: true, range: { from, to: from + quote.length } };
}

export function createAnchor(text: string, range: Range): Anchor {
  const { from, to } = range;
  if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || to <= from || to > text.length) {
    throw new RangeError(`Rango invalido: [${from}, ${to}) en un texto de ${text.length} caracteres`);
  }
  let prefixStart = Math.max(0, from - CONTEXT_LENGTH);
  if (prefixStart > 0 && isLowSurrogate(text.charCodeAt(prefixStart))) prefixStart++;
  let suffixEnd = Math.min(text.length, to + CONTEXT_LENGTH);
  if (suffixEnd < text.length && isHighSurrogate(text.charCodeAt(suffixEnd - 1))) suffixEnd--;
  return {
    exact: text.slice(from, to),
    prefix: text.slice(prefixStart, from),
    suffix: text.slice(to, suffixEnd),
  };
}

let rowA = new Int32Array(0);
let rowB = new Int32Array(0);

/**
 * Distancia de Levenshtein acotada: devuelve la distancia real si es <= max, o max + 1 si la supera.
 * Memoria O(min(n, m)) y trabajo O(n * max) por la banda de Ukkonen.
 */
function boundedLevenshtein(a: string, b: string, max: number): number {
  let start = 0;
  const minLength = Math.min(a.length, b.length);
  while (start < minLength && a.charCodeAt(start) === b.charCodeAt(start)) start++;
  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && a.charCodeAt(endA - 1) === b.charCodeAt(endB - 1)) {
    endA--;
    endB--;
  }
  const n = endA - start;
  const m = endB - start;
  const over = max + 1;
  if (Math.abs(n - m) > max) return over;
  if (n === 0 || m === 0) return Math.max(n, m);

  if (rowA.length < m + 2) {
    rowA = new Int32Array(m + 2);
    rowB = new Int32Array(m + 2);
  }
  let prev = rowA;
  let cur = rowB;
  const initialHi = Math.min(m, max);
  for (let j = 0; j <= initialHi; j++) prev[j] = j;
  if (initialHi < m) prev[initialHi + 1] = over;

  for (let i = 1; i <= n; i++) {
    const lo = Math.max(1, i - max);
    const hi = Math.min(m, i + max);
    cur[lo - 1] = lo === 1 ? i : over;
    const ca = a.charCodeAt(start + i - 1);
    let rowMin = cur[lo - 1] as number;
    for (let j = lo; j <= hi; j++) {
      const substitution = (prev[j - 1] as number) + (ca === b.charCodeAt(start + j - 1) ? 0 : 1);
      const deletion = (prev[j] as number) + 1;
      const insertion = (cur[j - 1] as number) + 1;
      let value = substitution < deletion ? substitution : deletion;
      if (insertion < value) value = insertion;
      if (value > over) value = over;
      cur[j] = value;
      if (value < rowMin) rowMin = value;
    }
    if (rowMin > max) return over;
    if (hi < m) cur[hi + 1] = over;
    const swap = prev;
    prev = cur;
    cur = swap;
  }
  return Math.min(prev[m] as number, over);
}

export function similarity(a: string, b: string): number {
  const maxLength = Math.max(a.length, b.length);
  if (maxLength === 0) return 1;
  return 1 - boundedLevenshtein(a, b, maxLength) / maxLength;
}

function maxDistanceFor(maxLength: number, minSimilarity: number): number {
  return Math.floor((1 - minSimilarity) * maxLength + 1e-9);
}

function commonSuffixLength(a: string, b: string): number {
  let count = 0;
  while (
    count < a.length &&
    count < b.length &&
    a.charCodeAt(a.length - 1 - count) === b.charCodeAt(b.length - 1 - count)
  ) {
    count++;
  }
  return count;
}

function commonPrefixLength(a: string, b: string): number {
  let count = 0;
  while (count < a.length && count < b.length && a.charCodeAt(count) === b.charCodeAt(count)) {
    count++;
  }
  return count;
}

function resolveExact(text: string, anchor: Anchor): Resolution {
  const found = occurrences(text, anchor.exact);
  if (found.length === 0) return null;
  let bestFrom = found[0] as number;
  if (found.length > 1) {
    let bestScore = -1;
    for (const from of found) {
      const to = from + anchor.exact.length;
      const score =
        commonSuffixLength(text.slice(Math.max(0, from - CONTEXT_LENGTH), from), anchor.prefix) +
        commonPrefixLength(text.slice(to, to + CONTEXT_LENGTH), anchor.suffix);
      if (score > bestScore) {
        bestScore = score;
        bestFrom = from;
      }
    }
  }
  return { range: { from: bestFrom, to: bestFrom + anchor.exact.length }, method: "exact", score: 1 };
}

function resolveByContext(text: string, anchor: Anchor): Resolution {
  const { exact, prefix, suffix } = anchor;
  if (prefix.length === 0 || suffix.length === 0) return null;
  const maxGap = 2 * exact.length + CONTEXT_LENGTH;
  let best: { range: Range; distance: number; length: number } | null = null;

  for (const prefixAt of occurrences(text, prefix)) {
    const from = prefixAt + prefix.length;
    let suffixAt = text.indexOf(suffix, from);
    while (suffixAt !== -1 && suffixAt - from <= maxGap) {
      const candidateLength = suffixAt - from;
      const maxLength = Math.max(candidateLength, exact.length);
      const allowed = maxDistanceFor(maxLength, CONTEXT_MIN_SIMILARITY);
      const distance = boundedLevenshtein(text.slice(from, suffixAt), exact, allowed);
      if (distance <= allowed) {
        const better = !best || distance / maxLength < best.distance / best.length;
        if (better) best = { range: { from, to: suffixAt }, distance, length: maxLength };
      }
      suffixAt = text.indexOf(suffix, suffixAt + 1);
    }
  }
  if (!best) return null;
  return { range: best.range, method: "context", score: 1 - best.distance / best.length };
}

const FUZZY_BAND_STEPS = [2, 6, 12];

function resolveFuzzy(text: string, anchor: Anchor): Resolution {
  const n = anchor.exact.length;
  if (n < FUZZY_MIN_EXACT_LENGTH || text.length > FUZZY_MAX_TEXT_LENGTH) return null;
  const maxLength = Math.floor(n * (1 + FUZZY_LENGTH_TOLERANCE));
  const fullBand = maxDistanceFor(Math.max(n, maxLength), FUZZY_MIN_SIMILARITY);

  const isGap = new Uint8Array(text.length + 1).fill(1);
  const wordChar = /[\p{L}\p{N}_]/u;
  for (let i = 0; i < text.length; i++) isGap[i] = wordChar.test(text[i] as string) ? 0 : 1;

  for (const band of [...FUZZY_BAND_STEPS.filter((step) => step < fullBand), fullBand]) {
    const found = searchFuzzy(text, anchor.exact, isGap, band);
    if (found) return found;
  }
  return null;
}

function searchFuzzy(text: string, exact: string, isGap: Uint8Array, band: number): Resolution {
  const n = exact.length;
  const minLength = Math.ceil(n * (1 - FUZZY_LENGTH_TOLERANCE));
  const maxLength = Math.floor(n * (1 + FUZZY_LENGTH_TOLERANCE));
  const over = band + 1;

  const rowSize = maxLength + 2;
  if (rowA.length < rowSize) {
    rowA = new Int32Array(rowSize);
    rowB = new Int32Array(rowSize);
  }

  let best: { range: Range; score: number } | null = null;
  for (let from = 0; from < text.length; from++) {
    if (isGap[from] || (from > 0 && !isGap[from - 1])) continue;
    const width = Math.min(maxLength, text.length - from);
    if (width < minLength) break;

    let prev = rowA;
    let cur = rowB;
    const initialHi = Math.min(width, band);
    for (let j = 0; j <= initialHi; j++) prev[j] = j;
    if (initialHi < width) prev[initialHi + 1] = over;

    let alive = true;
    for (let i = 1; i <= n; i++) {
      const lo = Math.max(1, i - band);
      const hi = Math.min(width, i + band);
      if (lo > hi) {
        alive = false;
        break;
      }
      cur[lo - 1] = lo === 1 ? i : over;
      const ca = exact.charCodeAt(i - 1);
      let rowMin = cur[lo - 1] as number;
      for (let j = lo; j <= hi; j++) {
        const substitution = (prev[j - 1] as number) + (ca === text.charCodeAt(from + j - 1) ? 0 : 1);
        const deletion = (prev[j] as number) + 1;
        const insertion = (cur[j - 1] as number) + 1;
        let value = substitution < deletion ? substitution : deletion;
        if (insertion < value) value = insertion;
        if (value > over) value = over;
        cur[j] = value;
        if (value < rowMin) rowMin = value;
      }
      if (rowMin > band) {
        alive = false;
        break;
      }
      if (hi < width) cur[hi + 1] = over;
      const swap = prev;
      prev = cur;
      cur = swap;
    }
    if (!alive) continue;

    const lastLo = Math.max(1, n - band);
    const lastHi = Math.min(width, n + band);
    for (let length = Math.max(minLength, lastLo); length <= lastHi; length++) {
      const to = from + length;
      if (isGap[to - 1] || !isGap[to]) continue;
      const distance = prev[length] as number;
      const longest = Math.max(length, n);
      if (distance > band || distance > maxDistanceFor(longest, FUZZY_MIN_SIMILARITY)) continue;
      const score = 1 - distance / longest;
      if (!best || score > best.score) best = { range: { from, to }, score };
    }
  }
  if (!best) return null;
  return { range: best.range, method: "fuzzy", score: best.score };
}

export function resolveAnchor(text: string, anchor: Anchor): Resolution {
  return resolveExact(text, anchor) ?? resolveByContext(text, anchor) ?? resolveFuzzy(text, anchor);
}
