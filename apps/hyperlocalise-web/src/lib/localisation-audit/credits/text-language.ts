/*
 * Copyright (c) 2026 Hyperlocalise Pty Ltd
 *
 * Use of this software is governed by the Business Source License 1.1
 * included in this application's LICENSE file.
 *
 * Change Date: Four years after publication of the applicable version.
 *
 * On the Change Date, in accordance with the Business Source License, use
 * of this software will be governed by the GNU General Public License
 * Version 2.0 or later.
 */

/**
 * Function words that are common in one language and rare in the others listed here.
 * Words shared between these languages (`de`, `en`, `la`, `le`, `il`, `que`, `para`,
 * `por`, `do`, `da`, `nos`, `as`, `is`, `on`) are left out on purpose, so a hit is
 * evidence for one language only.
 */
const FUNCTION_WORDS: Readonly<Record<string, ReadonlySet<string>>> = {
  en: new Set([
    "the",
    "and",
    "of",
    "to",
    "with",
    "for",
    "your",
    "you",
    "our",
    "are",
    "this",
    "that",
    "from",
    "we",
    "it",
    "be",
    "or",
    "can",
    "will",
    "have",
    "more",
    "about",
    "how",
    "what",
    "all",
  ]),
  fr: new Set([
    "les",
    "des",
    "et",
    "est",
    "pour",
    "avec",
    "une",
    "du",
    "vous",
    "votre",
    "vos",
    "notre",
    "sur",
    "dans",
    "qui",
    "pas",
    "au",
    "aux",
    "ce",
    "cette",
    "sont",
    "être",
  ]),
  de: new Set([
    "der",
    "das",
    "und",
    "ist",
    "mit",
    "für",
    "nicht",
    "sie",
    "wir",
    "ein",
    "eine",
    "auf",
    "zu",
    "den",
    "von",
    "ihre",
    "ihr",
    "auch",
    "oder",
    "sich",
    "dem",
    "werden",
    "unsere",
    "mehr",
  ]),
  es: new Set([
    "el",
    "los",
    "las",
    "y",
    "su",
    "sus",
    "más",
    "nuestro",
    "nuestra",
    "nuestros",
    "puedes",
    "tus",
    "también",
    "hay",
    "muy",
    "pero",
    "cuando",
    "usted",
  ]),
  it: new Set([
    "gli",
    "della",
    "delle",
    "di",
    "è",
    "che",
    "non",
    "sono",
    "nel",
    "alla",
    "questo",
    "anche",
    "più",
    "tuo",
    "tua",
    "nostro",
    "dei",
    "degli",
  ]),
  pt: new Set([
    "o",
    "os",
    "é",
    "com",
    "uma",
    "não",
    "dos",
    "das",
    "em",
    "seu",
    "sua",
    "mais",
    "você",
    "nosso",
    "nossa",
    "ao",
    "também",
    "muito",
    "pelo",
    "pela",
    "isso",
  ]),
  nl: new Set([
    "het",
    "een",
    "niet",
    "met",
    "voor",
    "zijn",
    "ook",
    "aan",
    "wij",
    "uw",
    "naar",
    "worden",
    "jouw",
    "onze",
  ]),
};

/** Fewer words than this is too little text to judge the language. */
const MIN_WORDS = 25;
/** The winning language needs at least this many function-word hits. */
const MIN_HITS = 6;
/** The winning language needs this many times the hits of the runner-up. */
const MIN_MARGIN = 2;

export function hasFunctionWordProfile(language: string): boolean {
  return language in FUNCTION_WORDS;
}

/**
 * Best guess at the language of a Latin-script text sample, from function words.
 * Returns null when the sample is short or no language clearly wins.
 * Only languages passed in `candidates` (that have a profile) are considered.
 */
export function detectLatinTextLanguage(text: string, candidates: string[]): string | null {
  const languages = [...new Set(candidates)].filter(hasFunctionWordProfile);
  if (languages.length < 2) return null;
  const words = text.toLowerCase().match(/\p{L}+/gu) ?? [];
  if (words.length < MIN_WORDS) return null;

  const hits = languages.map((language) => {
    const profile = FUNCTION_WORDS[language]!;
    return { language, count: words.filter((word) => profile.has(word)).length };
  });
  const [best, runnerUp] = hits.toSorted((a, b) => b.count - a.count);
  if (!best || best.count < MIN_HITS) return null;
  if (runnerUp && best.count < runnerUp.count * MIN_MARGIN) return null;
  return best.language;
}

/** How many words in the text are function words of the given language. */
export function functionWordHits(text: string, language: string): number {
  const profile = FUNCTION_WORDS[language];
  if (!profile) return 0;
  const words = text.toLowerCase().match(/\p{L}+/gu) ?? [];
  return words.filter((word) => profile.has(word)).length;
}

/** Share of words that must be English function words for prose to read as English. */
const ENGLISH_FUNCTION_WORD_SHARE = 0.2;

/**
 * Whether a text sample reads as English prose, without a profile for the other
 * language. English prose is about a third function words; other Latin-script
 * languages rarely reach a fifth with this list.
 */
export function readsAsEnglish(text: string): boolean {
  const words = text.toLowerCase().match(/\p{L}+/gu) ?? [];
  if (words.length < MIN_WORDS) return false;
  const hits = functionWordHits(text, "en");
  return hits >= MIN_HITS && hits / words.length >= ENGLISH_FUNCTION_WORD_SHARE;
}

/**
 * Body-text language of a Latin-script page: the source or target language when
 * function words decide it, otherwise `source` when the source is English and the
 * text reads as English prose. Null when the sample cannot decide.
 */
export function detectBodyLanguage(text: string, source: string, target: string): string | null {
  const detected = detectLatinTextLanguage(text, [source, target]);
  if (detected) return detected;
  if (source === "en" && !hasFunctionWordProfile(target) && readsAsEnglish(text)) return "en";
  return null;
}
