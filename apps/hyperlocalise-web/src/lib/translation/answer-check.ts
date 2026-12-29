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
import { createHash } from "node:crypto";

import { createLogger } from "@/lib/log";

const logger = createLogger("answer-check");

/**
 * What is wrong with an answer that is not a translation. The values are logged and dashboards
 * read them, so do not rename them.
 */
export type AnswerProblemReason = "wrong_script" | "model_notes" | "stray_symbols" | "empty_answer";

export type AnswerProblem = {
  reason: AnswerProblemReason;
  /** The correction to send back to the model. It holds none of the answer's text. */
  correction: string;
};

/** How many answers a string may get for a language before it is left untranslated. */
export const MAX_ANSWERS = 3;

const EMPTY_CORRECTION =
  "The answer was empty. Return the translation. If the text needs no translation, return the source text unchanged.";
const NOTES_CORRECTION =
  "The answer has notes about the translation in it. Return the translation alone, with no notes, reasoning or alternatives.";

const SYMBOLS_CORRECTION =
  "The answer has stray symbols in it, such as broken characters, repeated symbols or brackets without a pair. Return the translation alone, without them.";

/**
 * Phrases models leave behind when they think out loud in the answer, or answer the request instead
 * of translating.
 */
const MODEL_NOTES =
  /\bwait\b[\s\S]{0,60}\b(?:only|final|need|must|translate|output|source|typo)\b|\b(?:final|output) only\b|\bneed (?:only|no|translate)\b|\bplease provide (?:the|your)\b[\s\S]{0,30}\btext\b|\bno source text\b/i;
/** The marks around a model's turn, such as `<|im_end|>` and `</final>`. */
const CONTROL_TOKENS =
  /<\/?\|[a-z_]+\|?>?|<\|\/?[a-z_]+\|>|<\/?(?:final|think|thinking|analysis)>/i;
const LOCALE_CODE = /\b[a-z]{2,3}-[A-Z]{2}\b/g;
/** Characters no font has a picture for: the replacement character, private use, or unassigned. */
const BROKEN_CHARACTER =
  /[\u{FFFD}\u{E000}-\u{F8FF}\u{40000}-\u{DFFFF}\u{F0000}-\u{10FFFF}]|[\u{FFFE}\u{FFFF}\u{1FFFE}\u{1FFFF}\u{2FFFE}\u{2FFFF}\u{3FFFE}\u{3FFFF}\u{EFFFE}\u{EFFFF}]/u;
/**
 * One to three symbols that stand four or more times in a row. Dots, dashes, exclamation marks and
 * the like do that in a normal text, in their Chinese and Japanese forms too, and so do the brackets
 * of nested ICU blocks.
 */
const REPEATED_SYMBOLS =
  /((?:(?![.…,_\-–—=*~·•/\\|'"{}()[\]<>!?。．，、・〜～！？ー＿－＝＊／｜])[\p{P}\p{S}]){1,3})\1{3}/u;
/** The brackets and full-width punctuation of Chinese and Japanese. */
const EAST_ASIAN_MARKS =
  /[\u3001-\u3003\u3008-\u301F\uFF01-\uFF0F\uFF1A-\uFF20\uFF3B-\uFF40\uFF5B-\uFF65]/;

const SCRIPTS_BY_CODE: Record<string, readonly string[]> = {
  Arab: ["Arabic"],
  Armn: ["Armenian"],
  Beng: ["Bengali"],
  Cans: ["Canadian_Aboriginal"],
  Cher: ["Cherokee"],
  Cyrl: ["Cyrillic"],
  Deva: ["Devanagari"],
  Ethi: ["Ethiopic"],
  Geor: ["Georgian"],
  Grek: ["Greek"],
  Gujr: ["Gujarati"],
  Guru: ["Gurmukhi"],
  Hans: ["Han", "Bopomofo"],
  Hant: ["Han", "Bopomofo"],
  Hebr: ["Hebrew"],
  Jpan: ["Han", "Hiragana", "Katakana"],
  Khmr: ["Khmer"],
  Knda: ["Kannada"],
  Kore: ["Hangul", "Han"],
  Laoo: ["Lao"],
  Latn: ["Latin"],
  Mlym: ["Malayalam"],
  Mong: ["Mongolian"],
  Mymr: ["Myanmar"],
  Orya: ["Oriya"],
  Sinh: ["Sinhala"],
  Taml: ["Tamil"],
  Telu: ["Telugu"],
  Thaa: ["Thaana"],
  Thai: ["Thai"],
  Tibt: ["Tibetan"],
};

/** Languages written in more than one script whose locale often does not say which. */
const ALSO_WRITTEN_IN: Record<string, readonly string[]> = {
  az: ["Cyrillic", "Arabic"],
  bs: ["Cyrillic"],
  kk: ["Arabic"],
  ks: ["Devanagari"],
  ku: ["Arabic", "Cyrillic"],
  ky: ["Arabic"],
  mn: ["Mongolian"],
  ms: ["Arabic"],
  pa: ["Arabic"],
  sd: ["Devanagari"],
  tg: ["Arabic"],
  tk: ["Cyrillic", "Arabic"],
  ug: ["Cyrillic"],
  uz: ["Cyrillic", "Arabic"],
};

/**
 * The writing systems looked for. A rarer one is left alone, and Latin letters are always fine:
 * brand names, units and code are written with them.
 */
const SCRIPT_PATTERNS = new Map(
  [...new Set(Object.values(SCRIPTS_BY_CODE).flat())]
    .filter((script) => script !== "Latin")
    .sort()
    .map((script) => [script, new RegExp(`\\p{Script=${script}}`, "u")] as const),
);
const GREEK_WORD = /\p{Script=Greek}{2}/u;
// eslint-disable-next-line no-control-regex
const ASCII_ONLY = /^[\x00-\x7f]*$/;

function parseLocale(locale: string): Intl.Locale | null {
  try {
    return new Intl.Locale(locale.trim().replaceAll("_", "-"));
  } catch {
    return null;
  }
}

/** The writing systems a locale's text uses besides Latin, or null when that is not known. */
function scriptsOf(locale: string): readonly string[] | null {
  const parsed = parseLocale(locale);
  const scripts = SCRIPTS_BY_CODE[parsed?.maximize().script ?? ""];
  if (!parsed || !scripts) return null;
  return parsed.script ? scripts : [...scripts, ...(ALSO_WRITTEN_IN[parsed.language] ?? [])];
}

type AnswerCheckInput = {
  locale: string;
  source: string;
  text: string;
  /** May stand in the answer in any writing system: the target side of the project's glossary. */
  allowedTerms?: readonly string[];
  /**
   * What the customer told the model. It can ask for a name in another writing system, so an
   * answer may use the ones found here.
   */
  instructions?: string;
};

function withoutTerms(text: string, terms: readonly string[] = []) {
  let rest = text;
  for (const term of terms) {
    if (!ASCII_ONLY.test(term)) rest = rest.replaceAll(term, " ");
  }
  return rest;
}

/**
 * The request in place of its answer, such as "Translate from en-US to da-DK": it names the target
 * language's code and another one, and the source names none.
 */
function repeatsRequest({ locale, source, text }: AnswerCheckInput) {
  const codes: readonly string[] = text.match(LOCALE_CODE) ?? [];
  return (
    codes.length > 1 &&
    codes.slice(0, 3).includes(locale.trim().replaceAll("_", "-")) &&
    source.match(LOCALE_CODE) === null
  );
}

function hasPairedBrackets(text: string) {
  let open = 0;
  for (const character of text) {
    if (character === "【") open += 1;
    if (character === "】" && --open < 0) return false;
  }
  return open === 0;
}

/**
 * What a model leaves behind when it goes off the rails: characters that stand for nothing, one
 * symbol over and over, and East Asian brackets out of place.
 */
function hasStraySymbols({ locale, source, text, allowedTerms, instructions }: AnswerCheckInput) {
  const rest = withoutTerms(text, allowedTerms);
  if ([BROKEN_CHARACTER, REPEATED_SYMBOLS].some((re) => re.test(rest) && !re.test(source))) {
    return true;
  }
  const own = scriptsOf(locale);
  if (!own) return false;
  if (own.includes("Han")) return !hasPairedBrackets(rest) && hasPairedBrackets(source);
  return (
    EAST_ASIAN_MARKS.test(rest) &&
    !EAST_ASIAN_MARKS.test(source) &&
    !EAST_ASIAN_MARKS.test(instructions ?? "")
  );
}

function foreignScripts({ locale, source, text, allowedTerms, instructions }: AnswerCheckInput) {
  const own = scriptsOf(locale);
  if (!own || ASCII_ONLY.test(text)) return [];
  const rest = withoutTerms(text, allowedTerms);
  return [...SCRIPT_PATTERNS]
    .filter(
      ([script, pattern]) =>
        !own.includes(script) &&
        // A Greek letter on its own is a symbol: Ω, Δ or π.
        (script === "Greek" ? GREEK_WORD : pattern).test(rest) &&
        !pattern.test(source) &&
        !pattern.test(instructions ?? ""),
    )
    .map(([script]) => script);
}

/**
 * Says what is wrong with an answer that is not a translation: no text at all, letters from a
 * writing system the target language does not use, the model's own notes, or stray symbols. The
 * format checks do not look at the language, so such an answer passes them. Every rule leaves alone
 * what the source has too. The Go services have the same rules in `internal/i18n/answercheck`, and
 * both run its `testdata/cases.json`.
 */
export function findAnswerProblem(input: AnswerCheckInput): AnswerProblem | null {
  if (!input.text.trim()) {
    return input.source.trim() ? { reason: "empty_answer", correction: EMPTY_CORRECTION } : null;
  }
  // The notes are in English. An answer in English can hold the same words as part of the
  // translation, and so can one that keeps words of its source.
  const hasNotes =
    parseLocale(input.locale)?.language !== "en" &&
    MODEL_NOTES.test(input.text) &&
    !MODEL_NOTES.test(input.source);
  const hasTokens = CONTROL_TOKENS.test(input.text) && !CONTROL_TOKENS.test(input.source);
  if (hasNotes || hasTokens || repeatsRequest(input)) {
    return { reason: "model_notes", correction: NOTES_CORRECTION };
  }
  const scripts = foreignScripts(input);
  if (scripts.length > 0) {
    return {
      reason: "wrong_script",
      correction: `The answer has ${scripts.join(" and ")} characters, which neither the target language nor the source text uses. Write the whole translation in the target language and leave those characters out.`,
    };
  }
  if (hasStraySymbols(input)) return { reason: "stray_symbols", correction: SYMBOLS_CORRECTION };
  return null;
}

/** The feature that asked for a translation, and the ids to find it by in the logs. */
export type TranslationOrigin = {
  flow: "string_job" | "editor_suggestion" | "contentful";
  /** The string's key. It is logged as a hash: customers choose their own keys. */
  key?: string;
  organizationId?: string;
  projectId?: string;
  jobId?: string;
};

/**
 * Logs an answer that was thrown away, without its text. A dashboard and alerts read the line and
 * its fields, and the Go services write the same one.
 */
export function logRejectedAnswer(rejected: {
  origin: TranslationOrigin;
  reason: AnswerProblemReason;
  locale: string;
  /** The model that was asked. */
  model: string | undefined;
  /** What the provider reported, if it did. */
  responseModel?: string;
  stopReason?: string;
  /** Counts the answers for this string and language from 1. */
  attempt: number;
}) {
  const { origin } = rejected;
  logger.warn(
    {
      flow: origin.flow,
      reason: rejected.reason,
      answer_source: "model",
      locale: rejected.locale,
      model: rejected.model ?? "unknown",
      response_model: rejected.responseModel,
      stop_reason: rejected.stopReason,
      attempt: rejected.attempt,
      final: rejected.attempt >= MAX_ANSWERS,
      string_key_hash: origin.key === undefined ? undefined : hashStringKey(origin.key),
      organization_id: origin.organizationId,
      project_id: origin.projectId,
      job_id: origin.jobId,
    },
    "translation.answer_rejected",
  );
}

export function hashStringKey(key: string): string {
  return createHash("sha256").update(key).digest("hex").slice(0, 16);
}
