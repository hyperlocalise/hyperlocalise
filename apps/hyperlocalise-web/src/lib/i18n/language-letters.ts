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
import { contentLang } from "./content-language";

/**
 * One letter that people know a language by, for drawings. It is not a UI message and must not be
 * translated. A language that is written with plain A to Z has none. Add one only when someone who
 * reads the language has checked it.
 */
const LETTERS: Partial<Record<string, string>> = {
  am: "አ",
  ar: "ع",
  as: "অ",
  az: "ə",
  be: "Ў",
  bg: "Ъ",
  bn: "অ",
  bs: "đ",
  ca: "ç",
  cs: "ř",
  cy: "ŵ",
  da: "æ",
  de: "ß",
  el: "Ω",
  es: "ñ",
  et: "õ",
  fa: "پ",
  fi: "ä",
  fr: "ç",
  gu: "અ",
  he: "א",
  hi: "अ",
  hr: "č",
  hu: "ő",
  hy: "Ա",
  is: "þ",
  it: "è",
  ja: "あ",
  ka: "ა",
  kk: "Ә",
  km: "ក",
  kn: "ಅ",
  ko: "한",
  lo: "ກ",
  lt: "ė",
  lv: "ņ",
  mk: "Ѓ",
  ml: "അ",
  mn: "Ө",
  mr: "अ",
  mt: "ħ",
  my: "က",
  nb: "ø",
  ne: "अ",
  nn: "ø",
  no: "ø",
  or: "ଅ",
  pa: "ਅ",
  pl: "ł",
  pt: "ã",
  ro: "ș",
  ru: "Я",
  si: "අ",
  sk: "ľ",
  sl: "š",
  sq: "ë",
  sr: "Ђ",
  "sr-Latn": "đ",
  sv: "å",
  ta: "அ",
  te: "అ",
  th: "ก",
  tr: "ğ",
  uk: "Ї",
  ur: "ے",
  vi: "đ",
  yue: "文",
  zh: "文",
};

/** The letter for a language, or null when we have none for it or can't read the locale. */
export function languageLetter(locale: string): string | null {
  try {
    const { language, script } = new Intl.Locale(contentLang(locale)).maximize();
    return LETTERS[`${language}-${script}`] ?? LETTERS[language] ?? null;
  } catch {
    return null;
  }
}

const ARABIC_QUESTION_MARK: ReadonlySet<string> = new Set([
  "ar",
  "ckb",
  "fa",
  "ps",
  "sd",
  "ug",
  "ur",
]);

/** The question mark that people write in a language. Spanish opens a question with one too. */
export function questionMark(locale: string): string {
  const [language = ""] = contentLang(locale).toLowerCase().split("-");
  if (language === "es") return "¿?";
  return ARABIC_QUESTION_MARK.has(language) ? "؟" : "?";
}
