// The number guardrail. A figure in an outbound email must exist in a
// verified research item, or the draft is blocked.
//
// Every figure, in a draft or in research, is reduced to one canonical form:
// an optional currency sign, the plain value, and "%" for percentages.
//   "$2M", "$2,000,000", "2 million dollars"  -> "$2000000"
//   "12 percent", "12%"                       -> "12%"
//   "twelve", "a dozen", "12"                 -> "12"
// A draft figure passes only if the same canonical form is in research.
import type { ResearchItem } from "../types.ts";

// ---- The rules, in one place ----------------------------------------------

const WORD_VALUES: Record<string, number> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
  ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16,
  seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50,
  sixty: 60, seventy: 70, eighty: 80, ninety: 90,
};
// Words that multiply what came before them.
const SCALES: Record<string, number> = {
  dozen: 12, hundred: 100,
  thousand: 1e3, k: 1e3,
  million: 1e6, m: 1e6, mm: 1e6, mn: 1e6,
  billion: 1e9, b: 1e9, bn: 1e9,
  trillion: 1e12,
};
const CURRENCIES: Record<string, string> = {
  $: "$", usd: "$", dollar: "$", dollars: "$",
  "€": "€", eur: "€", euro: "€", euros: "€",
  "£": "£", gbp: "£", pound: "£", pounds: "£",
};
const PERCENT = ["%", "percent", "per cent", "pct"];

// Small numbers are not claims ("15 minutes", "two partners"). A figure is
// checked when it has a currency, a percent, or a scale word; when digits
// run to four or more or use a thousands separator; or when it is spelled
// out at ten or above ("twelve teams", "a dozen").
const WORD_THRESHOLD = 10;

// ---- The pattern built from the rules -------------------------------------

const alt = (words: string[]) =>
  words.sort((a, b) => b.length - a.length).map((w) => w.replace(/[$.]/g, "\\$&").replace(/ /g, "\\s+")).join("|");
const NUMBER_WORD = `(?:${alt([...Object.keys(WORD_VALUES), "dozen", "hundred", "thousand", "million", "billion", "trillion"])})`;
const WORD_NUMBER = `(?:a\\s+(?=(?:dozen|hundred|thousand|million|billion|trillion)\\b))?${NUMBER_WORD}(?:[\\s-]+${NUMBER_WORD})*\\b`;
const DIGITS = `\\d+(?:,\\d{3})*(?:\\.\\d+)?`;
const NUMBER_RE = new RegExp(
  `(?<![\\w.,$€£])([$€£])?\\s?(${DIGITS}|${WORD_NUMBER})` +
    `(?:\\s?(${alt(Object.keys(SCALES))})\\b)?` +
    `(?:\\s?(${alt(PERCENT.slice(1))})\\b|(%)|\\s(${alt(Object.keys(CURRENCIES).filter((c) => /\w/.test(c)))})\\b)?`,
  "gi",
);

interface Figure { raw: string; canonical: string; claim: boolean }

function wordsToNumber(text: string): number {
  let total = 0;
  let current = 0;
  for (const w of text.toLowerCase().split(/[\s-]+/)) {
    if (w === "a") continue;
    if (w in WORD_VALUES) current += WORD_VALUES[w];
    else if (w === "dozen" || w === "hundred") current = (current || 1) * SCALES[w];
    else if (w in SCALES) { total += (current || 1) * SCALES[w]; current = 0; }
  }
  return total + current;
}

function parse(m: RegExpMatchArray): Figure {
  const [raw, sign, core, scale, pctWord, pctSign, curWord] = m;
  const isDigits = /^\d/.test(core);
  let value = isDigits ? Number(core.replace(/,/g, "")) : wordsToNumber(core);
  if (scale) value *= SCALES[scale.toLowerCase()];
  value = Math.round(value * 1e6) / 1e6;
  const currency = CURRENCIES[(sign || curWord || "").toLowerCase()] ?? "";
  const percent = Boolean(pctWord || pctSign);
  const claim = Boolean(currency || percent || scale) ||
    (isDigits ? /,|\d{4}/.test(core) : value >= WORD_THRESHOLD || /dozen|hundred|thousand|million|billion|trillion/i.test(core));
  return { raw: raw.trim(), canonical: `${currency}${value}${percent ? "%" : ""}`, claim };
}

function figures(text: string): Figure[] {
  return [...String(text || "").matchAll(NUMBER_RE)].map(parse);
}

// ---- The check ------------------------------------------------------------

// Canonical form of one figure ("$2M" -> "$2000000"). Text that holds no
// figure comes back trimmed and upper-cased, so it can still match itself.
export function normalizeNumber(tok: string): string {
  return figures(tok)[0]?.canonical ?? String(tok).trim().toUpperCase();
}

// Figures in a draft that read as claims, as written.
export function extractNumbers(text: string): string[] {
  return figures(text).filter((f) => f.claim).map((f) => f.raw);
}

// Every number quotable in an email, from verified items only.
export function allowedNumbers(items: readonly ResearchItem[]): Set<string> {
  const out = new Set<string>();
  for (const item of items) {
    if (!item.verified) continue;
    for (const tok of item.numbers) out.add(normalizeNumber(tok));
  }
  return out;
}

export function unsourcedNumbers(text: string, allowed: ReadonlySet<string>): string[] {
  const bad: string[] = [];
  const seen = new Set<string>();
  for (const f of figures(text)) {
    if (!f.claim || allowed.has(f.canonical) || seen.has(f.canonical)) continue;
    seen.add(f.canonical);
    bad.push(f.raw);
  }
  return bad;
}
