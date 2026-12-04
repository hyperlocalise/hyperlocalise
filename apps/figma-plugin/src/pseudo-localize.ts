/**
 * Pseudo-localization: accented, longer, bracketed text that tests a layout before real
 * translations exist. Accents show hard-coded or clipped text, expansion shows what breaks
 * when languages run longer, brackets show truncation at either end.
 */
export const PSEUDO_LOCALE = "qps-ploc";
export const PSEUDO_LOCALE_LABEL = "Pseudo";

export type PseudoOptions = {
  /** Extra length as a percentage of the letters, such as 35. */
  expansionPercent: number;
  accents: boolean;
  brackets: boolean;
};

export const DEFAULT_PSEUDO_OPTIONS: PseudoOptions = {
  expansionPercent: 35,
  accents: true,
  brackets: true,
};

const ACCENTS: Record<string, string> = {
  a: "á",
  b: "ƀ",
  c: "ç",
  d: "ð",
  e: "é",
  f: "ƒ",
  g: "ĝ",
  h: "ĥ",
  i: "í",
  j: "ĵ",
  k: "ķ",
  l: "ļ",
  m: "ɱ",
  n: "ñ",
  o: "ó",
  p: "þ",
  q: "ǫ",
  r: "ŕ",
  s: "š",
  t: "ţ",
  u: "ú",
  v: "ṽ",
  w: "ŵ",
  x: "ẋ",
  y: "ý",
  z: "ž",
  A: "Á",
  B: "Ɓ",
  C: "Ç",
  D: "Ð",
  E: "É",
  F: "Ƒ",
  G: "Ĝ",
  H: "Ĥ",
  I: "Í",
  J: "Ĵ",
  K: "Ķ",
  L: "Ļ",
  M: "Ṁ",
  N: "Ñ",
  O: "Ó",
  P: "Þ",
  Q: "Ǫ",
  R: "Ŕ",
  S: "Š",
  T: "Ţ",
  U: "Ú",
  V: "Ṽ",
  W: "Ŵ",
  X: "Ẋ",
  Y: "Ý",
  Z: "Ž",
};

/** Placeholders, HTML tags and printf tokens pass through untouched. */
const PROTECTED = /\{\{[^{}]*\}\}|\{[^{}]*\}|%(?:\d+\$)?[sdif@]|<[^<>]+>/g;

const VOWELS = /[aeiouAEIOU]/;

function transform(text: string, options: PseudoOptions): { text: string; letters: number } {
  let out = "";
  let letters = 0;
  for (const char of text) {
    if (/\p{L}/u.test(char)) {
      letters += 1;
    }
    out += options.accents ? (ACCENTS[char] ?? char) : char;
  }
  return { text: out, letters };
}

/** Lengthens text by repeating vowels; text without vowels gets a `~` tail. */
function expand(text: string, source: string, extra: number, accents: boolean): string {
  if (extra <= 0) {
    return text;
  }
  const sourceChars = Array.from(source);
  const outChars = Array.from(text);
  const vowelIndexes = sourceChars
    .map((char, index) => (VOWELS.test(char) ? index : -1))
    .filter((index) => index >= 0);
  if (vowelIndexes.length === 0 || sourceChars.length !== outChars.length) {
    return `${text}${"~".repeat(extra)}`;
  }
  const repeats = new Map<number, number>();
  for (let added = 0; added < extra; added += 1) {
    const index = vowelIndexes[added % vowelIndexes.length]!;
    repeats.set(index, (repeats.get(index) ?? 0) + 1);
  }
  return outChars
    .map((char, index) => {
      const count = repeats.get(index) ?? 0;
      const vowel = accents ? char : sourceChars[index]!;
      return count > 0 ? char + vowel.repeat(count) : char;
    })
    .join("");
}

export function pseudoLocalize(source: string, options: PseudoOptions = DEFAULT_PSEUDO_OPTIONS) {
  if (!source.trim()) {
    return source;
  }
  const pieces: string[] = [];
  let lastIndex = 0;
  let totalLetters = 0;
  const plain: Array<{ index: number; source: string }> = [];
  for (const match of source.matchAll(PROTECTED)) {
    const index = match.index ?? 0;
    if (index > lastIndex) {
      plain.push({ index: pieces.length, source: source.slice(lastIndex, index) });
      pieces.push("");
    }
    pieces.push(match[0]);
    lastIndex = index + match[0].length;
  }
  if (lastIndex < source.length) {
    plain.push({ index: pieces.length, source: source.slice(lastIndex) });
    pieces.push("");
  }

  const transformed = plain.map((entry) => {
    const result = transform(entry.source, options);
    totalLetters += result.letters;
    return { ...entry, text: result.text, letters: result.letters };
  });
  let extra = Math.ceil((totalLetters * Math.max(0, options.expansionPercent)) / 100);
  for (const entry of transformed) {
    const share =
      totalLetters === 0
        ? 0
        : entry === transformed[transformed.length - 1]
          ? extra
          : Math.round((extra * entry.letters) / Math.max(1, totalLetters));
    const used = Math.min(share, extra);
    pieces[entry.index] = expand(entry.text, entry.source, used, options.accents);
    extra -= used;
    totalLetters -= entry.letters;
  }
  const body = pieces.join("");
  return options.brackets ? `[${body}]` : body;
}

export function mergePseudoOptions(value: unknown): PseudoOptions {
  if (!value || typeof value !== "object") {
    return { ...DEFAULT_PSEUDO_OPTIONS };
  }
  const candidate = value as Partial<Record<keyof PseudoOptions, unknown>>;
  const expansion =
    typeof candidate.expansionPercent === "number" && Number.isFinite(candidate.expansionPercent)
      ? Math.min(Math.max(Math.round(candidate.expansionPercent), 0), 300)
      : DEFAULT_PSEUDO_OPTIONS.expansionPercent;
  return {
    expansionPercent: expansion,
    accents:
      typeof candidate.accents === "boolean" ? candidate.accents : DEFAULT_PSEUDO_OPTIONS.accents,
    brackets:
      typeof candidate.brackets === "boolean"
        ? candidate.brackets
        : DEFAULT_PSEUDO_OPTIONS.brackets,
  };
}
