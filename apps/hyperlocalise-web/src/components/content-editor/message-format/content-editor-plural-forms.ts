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
import { parse, TYPE, type MessageFormatElement } from "@formatjs/icu-messageformat-parser";

import { messageFormatParsesIcu, normalizeMessageFormat } from "@/lib/i18n/message-format";

/*
 * Splits an ICU plural into one text per form and puts the forms back together, so a
 * translator edits each form on its own (HL-1374). Only a message that is one plural or
 * selectordinal and nothing else gets fields; text around the plural, several plurals and
 * a plural inside a select stay in the raw editor.
 */

export const CLDR_PLURAL_CATEGORIES = ["zero", "one", "two", "few", "many", "other"] as const;
export type PluralCategory = (typeof CLDR_PLURAL_CATEGORIES)[number];

export type PluralSource = {
  arg: string;
  pluralType: "plural" | "selectordinal";
  forms: ReadonlyMap<string, string>;
};

export type PluralForm = {
  key: string;
  isExact: boolean;
  /** Numbers this form is used for, such as "2, 3, 4", or the exact number. */
  example: string;
  sourceText: string;
  /** True when the source language has no such form and shows its `other` text. */
  sourceFromOther: boolean;
};

export type PluralFormFinding =
  | { kind: "empty"; severity: "error" }
  | { kind: "missing-token"; severity: "error"; token: string }
  | { kind: "syntax"; severity: "error" }
  | { kind: "missing-pound"; severity: "warning" };

const EXAMPLE_SEARCH_LIMIT = 200;
const EXAMPLES_PER_FORM = 3;
const TOKEN_PATTERN = /\{\w+\}|<\/?\w+\/?>/g;

function optionText(
  message: string,
  location: { start: { offset: number }; end: { offset: number } },
) {
  return message.slice(location.start.offset + 1, location.end.offset - 1);
}

function parseLoose(message: string): MessageFormatElement[] | null {
  try {
    return parse(message, { captureLocation: true });
  } catch {
    return null;
  }
}

/** The message as a plural with one text per form, or null when it can't be shown as fields. */
export function parsePluralMessage(
  message: string,
  messageFormat?: string | null,
): PluralSource | null {
  if (!messageFormatParsesIcu(normalizeMessageFormat(messageFormat))) {
    return null;
  }
  const elements = parseLoose(message.trim());
  if (!elements || elements.length !== 1 || elements[0].type !== TYPE.plural) {
    return null;
  }
  const element = elements[0];
  if (element.offset !== 0) {
    return null;
  }
  const trimmed = message.trim();
  const forms = new Map<string, string>();
  for (const [key, option] of Object.entries(element.options)) {
    if (!option.location) {
      return null;
    }
    forms.set(key, optionText(trimmed, option.location));
  }
  return {
    arg: element.value,
    pluralType: element.pluralType === "ordinal" ? "selectordinal" : "plural",
    forms,
  };
}

function pluralRules(locale: string, type: PluralSource["pluralType"]) {
  try {
    return new Intl.PluralRules(locale, {
      type: type === "selectordinal" ? "ordinal" : "cardinal",
    });
  } catch {
    return new Intl.PluralRules("en", { type: type === "selectordinal" ? "ordinal" : "cardinal" });
  }
}

/** The CLDR categories the locale uses, in CLDR order. */
export function pluralCategoriesFor(locale: string, type: PluralSource["pluralType"]) {
  const categories = pluralRules(locale, type).resolvedOptions().pluralCategories;
  return CLDR_PLURAL_CATEGORIES.filter((category) => categories.includes(category));
}

/** The first few numbers that fall into each category, such as `few` → "2, 3, 4". */
export function pluralExamplesFor(locale: string, type: PluralSource["pluralType"]) {
  const rules = pluralRules(locale, type);
  const found = new Map<string, number[]>();
  for (let n = 0; n <= EXAMPLE_SEARCH_LIMIT; n += 1) {
    const category = rules.select(n);
    const list = found.get(category) ?? [];
    if (list.length < EXAMPLES_PER_FORM) {
      list.push(n);
    }
    found.set(category, list);
  }
  const examples = new Map<string, string>();
  for (const category of CLDR_PLURAL_CATEGORIES) {
    const list = found.get(category);
    if (list && list.length > 0) {
      examples.set(category, list.join(", "));
    } else if (rules.select(1.5) === category) {
      examples.set(category, "1.5");
    }
  }
  return examples;
}

/** One form per exact match in the source, then one per CLDR category the target uses. */
export function pluralFormsFor(source: PluralSource, locale: string): PluralForm[] {
  const examples = pluralExamplesFor(locale, source.pluralType);
  const other = source.forms.get("other") ?? "";
  const exact = [...source.forms.entries()]
    .filter(([key]) => key.startsWith("="))
    .map(([key, text]) => ({
      key,
      isExact: true,
      example: key.slice(1),
      sourceText: text,
      sourceFromOther: false,
    }));
  const categories = pluralCategoriesFor(locale, source.pluralType).map((category) => {
    const text = source.forms.get(category);
    return {
      key: category,
      isExact: false,
      example: examples.get(category) ?? "",
      sourceText: text ?? other,
      sourceFromOther: text === undefined,
    };
  });
  return [...exact, ...categories];
}

/**
 * Puts the forms back together in form order. An empty form is left out, so QA reports it
 * as a missing plural case, but `other` always stays: ICU needs it to parse.
 * Returns "" when every form is empty, so the string reads as untranslated.
 */
export function serializePluralForms(
  source: PluralSource,
  forms: readonly PluralForm[],
  values: Readonly<Record<string, string>>,
) {
  if (forms.every((form) => (values[form.key] ?? "").trim().length === 0)) {
    return "";
  }
  const parts = forms
    .filter((form) => form.key === "other" || (values[form.key] ?? "").trim().length > 0)
    .map((form) => `${form.key} {${values[form.key] ?? ""}}`);
  return `{${source.arg}, ${source.pluralType}, ${parts.join(" ")}}`;
}

/**
 * The saved target as one text per form. Null when it is not a plural over the same
 * argument, or has a form the fields don't show (an `=0` only the target has, a category
 * the locale doesn't use), so the editor opens in the raw view instead of dropping text.
 */
export function pluralFormValues(
  target: string,
  source: PluralSource,
  forms: readonly PluralForm[],
): Record<string, string> | null {
  if (target.trim().length === 0) {
    return {};
  }
  const parsed = parsePluralMessage(target, "icu");
  if (!parsed || parsed.arg !== source.arg || parsed.pluralType !== source.pluralType) {
    return null;
  }
  const shownKeys = new Set(forms.map((form) => form.key));
  if ([...parsed.forms.keys()].some((key) => !shownKeys.has(key))) {
    return null;
  }
  return Object.fromEntries(parsed.forms.entries());
}

export function pluralFormTokens(text: string) {
  return [...new Set(text.match(TOKEN_PATTERN) ?? [])];
}

/** Takes the form's own findings: an empty form, a lost placeholder or tag, broken braces. */
export function pluralFormFindings(form: PluralForm, value: string): PluralFormFinding[] {
  if (value.trim().length === 0) {
    return [{ kind: "empty", severity: "error" }];
  }
  const findings: PluralFormFinding[] = [];
  if (parseLoose(`{n, plural, other {${value}}}`) === null) {
    findings.push({ kind: "syntax", severity: "error" });
  }
  const targetTokens = new Set(pluralFormTokens(value));
  for (const token of pluralFormTokens(form.sourceText)) {
    if (!targetTokens.has(token)) {
      findings.push({ kind: "missing-token", severity: "error", token });
    }
  }
  // A form that covers one number (Polish one, Arabic zero and two) may spell the number out.
  if (
    !form.isExact &&
    /[,.]/.test(form.example) &&
    form.sourceText.includes("#") &&
    !value.includes("#")
  ) {
    findings.push({ kind: "missing-pound", severity: "warning" });
  }
  return findings;
}

export function pluralFormStatus(findings: readonly PluralFormFinding[]) {
  if (findings.some((finding) => finding.severity === "error")) {
    return "error" as const;
  }
  return findings.length > 0 ? ("warning" as const) : ("ok" as const);
}

/** Which of the target's forms a TM match or AI suggestion fills, for a lone plural source. */
export type PluralSuggestionCoverage = {
  filled: string[];
  /** Forms the target needs that the suggestion leaves empty, in form order. */
  missing: string[];
};

function pluralSuggestionParts(
  sourceText: string,
  messageFormat: string | null | undefined,
  suggestion: string,
  locale: string,
) {
  const source = parsePluralMessage(sourceText, messageFormat);
  if (!source) return null;
  const parsed = parsePluralMessage(suggestion, "icu");
  if (!parsed || parsed.arg !== source.arg || parsed.pluralType !== source.pluralType) {
    return null;
  }
  const forms = pluralFormsFor(source, locale);
  // An exact case only the suggestion has, such as `=1 {One item}` in place of `one`, is
  // part of its translation: keep it, before the categories as the source's own are.
  const known = new Set(forms.map((form) => form.key));
  const exactOnlyInSuggestion = [...parsed.forms.keys()]
    .filter((key) => key.startsWith("=") && !known.has(key))
    .map((key) => ({
      key,
      isExact: true,
      example: key.slice(1),
      sourceText: source.forms.get("other") ?? "",
      sourceFromOther: true,
    }));
  const firstCategory = forms.findIndex((form) => !form.isExact);
  const at = firstCategory === -1 ? forms.length : firstCategory;
  return {
    source,
    forms: [...forms.slice(0, at), ...exactOnlyInSuggestion, ...forms.slice(at)],
    suggested: parsed.forms,
  };
}

/**
 * The forms a suggestion fills and the ones it lacks, such as an English-shaped TM match
 * (`one`, `other`) for a Polish target that also needs `few` and `many`. Null when the source
 * is not a lone plural or the suggestion is not a plural over the same argument.
 */
export function pluralSuggestionCoverage(
  sourceText: string,
  messageFormat: string | null | undefined,
  suggestion: string,
  locale: string,
): PluralSuggestionCoverage | null {
  const parts = pluralSuggestionParts(sourceText, messageFormat, suggestion, locale);
  if (!parts) return null;
  const filled = parts.forms
    .filter((form) => (parts.suggested.get(form.key) ?? "").trim().length > 0)
    .map((form) => form.key);
  // A category used for one number only, such as English `one`, is covered by an exact
  // case for that number (`=1`).
  const exactNumbers = new Set(
    filled.filter((key) => key.startsWith("=")).map((key) => key.slice(1)),
  );
  return {
    filled,
    missing: parts.forms
      .filter((form) => !filled.includes(form.key))
      .filter((form) => form.isExact || !exactNumbers.has(form.example))
      .map((form) => form.key),
  };
}

/**
 * The target after using a suggestion: its forms replace the target's, and a form it lacks
 * keeps the text the target already had, so using an English-shaped match does not wipe a
 * Polish `few` the translator wrote. Forms the language never selects are left out. Any
 * other suggestion, or a target that is not one plural, is used as it is.
 */
export function mergePluralSuggestion(
  sourceText: string,
  messageFormat: string | null | undefined,
  currentTarget: string,
  suggestion: string,
  locale: string,
) {
  const parts = pluralSuggestionParts(sourceText, messageFormat, suggestion, locale);
  if (!parts) return suggestion;
  const current = pluralFormValues(currentTarget, parts.source, parts.forms) ?? {};
  const values: Record<string, string> = {};
  for (const form of parts.forms) {
    const suggested = parts.suggested.get(form.key) ?? "";
    values[form.key] = suggested.trim().length > 0 ? suggested : (current[form.key] ?? "");
  }
  return serializePluralForms(parts.source, parts.forms, values);
}
