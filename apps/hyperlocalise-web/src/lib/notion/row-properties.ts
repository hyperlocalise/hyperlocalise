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
import {
  notionPlainText,
  notionRichText,
  type NotionPage,
  type NotionPropertySchema,
  type NotionPropertyValue,
} from "./client";
import type { NotionPageProperty } from "./page-markdown";

type Schema = Record<string, NotionPropertySchema>;

const LANGUAGE_PROPERTY = /^(?:language|locale)$/i;
const LANGUAGE_TYPES = new Set(["select", "multi_select", "rich_text"]);
const TRANSLATION_OF_PROPERTY = /^translation of$/i;

/** The texts of a row that people translate, beside its title. */
export function rowTexts(page: NotionPage): NotionPageProperty[] {
  return Object.entries(page.properties)
    .filter(([name, value]) => value.type === "rich_text" && !LANGUAGE_PROPERTY.test(name.trim()))
    .map(([name, value]) => ({ name, text: notionPlainText(value.rich_text).trim() }))
    .filter(({ text }) => text !== "")
    .toSorted((a, b) => (a.name < b.name ? -1 : 1));
}

/** The names a language goes by: its code, and its name in English and in the language itself. */
function languageNames(locale: string): string[] {
  const code = locale.replaceAll("_", "-");
  const names = [code.toLowerCase()];
  for (const displayLocale of ["en", code]) {
    try {
      const display = new Intl.DisplayNames([displayLocale], { type: "language" });
      names.push((display.of(code) ?? "").toLowerCase());
    } catch {
      // A made-up language code has no name.
    }
  }
  return names;
}

function matchesLocale(value: string, locale: string): boolean {
  const base = locale.split(/[-_]/)[0]!;
  const text = value.trim().toLowerCase().replaceAll("_", "-");
  return [...languageNames(locale), ...languageNames(base)].includes(text);
}

function languageProperty(schema: Schema) {
  return Object.entries(schema).find(
    ([name, { type }]) => LANGUAGE_PROPERTY.test(name.trim()) && LANGUAGE_TYPES.has(type),
  );
}

function languageOf(page: NotionPage): string {
  const value = Object.entries(page.properties).find(([name]) =>
    LANGUAGE_PROPERTY.test(name.trim()),
  )?.[1];
  return value?.select?.name ?? value?.multi_select?.[0]?.name ?? notionPlainText(value?.rich_text);
}

/** Whether a row says that it is in one of the languages the project translates into. */
export function isTranslatedRow(
  page: NotionPage,
  sourceLocale: string,
  targetLocales: readonly string[],
): boolean {
  const language = languageOf(page);
  return (
    language !== "" &&
    !matchesLocale(language, sourceLocale) &&
    targetLocales.some((locale) => matchesLocale(language, locale))
  );
}

/** Whether rows say their language, so that their titles don't have to. */
export function hasLanguageProperty(schema: Schema): boolean {
  return languageProperty(schema) !== undefined;
}

function copiedValue(value: NotionPropertyValue): unknown {
  switch (value.type) {
    case "select":
      return value.select ? { select: { name: value.select.name } } : undefined;
    case "status":
      return value.status ? { status: { name: value.status.name } } : undefined;
    case "multi_select":
      return value.multi_select?.length
        ? { multi_select: value.multi_select.map(({ name }) => ({ name })) }
        : undefined;
    case "number":
      return value.number == null ? undefined : { number: value.number };
    case "checkbox":
      return { checkbox: value.checkbox === true };
    case "date":
      return value.date ? { date: value.date } : undefined;
    case "url":
      return value.url ? { url: value.url } : undefined;
    case "email":
      return value.email ? { email: value.email } : undefined;
    case "phone_number":
      return value.phone_number ? { phone_number: value.phone_number } : undefined;
    case "people":
      return value.people?.length ? { people: value.people.map(({ id }) => ({ id })) } : undefined;
    case "relation":
      return value.relation?.length
        ? { relation: value.relation.map(({ id }) => ({ id })) }
        : undefined;
    default:
      // Notion fills in the others itself, and files would have to be uploaded again.
      return undefined;
  }
}

/** What a new row for a translation starts with: the values of its source, and its language. */
export function newRowProperties(input: {
  source: NotionPage;
  schema: Schema;
  locale: string;
}): Record<string, unknown> {
  const properties: Record<string, unknown> = {};
  for (const [name, value] of Object.entries(input.source.properties)) {
    const copy = copiedValue(value);
    if (copy !== undefined) properties[name] = copy;
  }
  const language = languageProperty(input.schema);
  if (language) {
    const [name, property] = language;
    const options = property.select?.options ?? property.multi_select?.options ?? [];
    const value =
      options.find((option) => matchesLocale(option.name, input.locale))?.name ?? input.locale;
    properties[name] =
      property.type === "select"
        ? { select: { name: value } }
        : property.type === "multi_select"
          ? { multi_select: [{ name: value }] }
          : { rich_text: notionRichText(value) };
  }
  for (const [name, { type }] of Object.entries(input.schema)) {
    if (type === "relation" && TRANSLATION_OF_PROPERTY.test(name.trim())) {
      properties[name] = { relation: [{ id: input.source.id }] };
    }
  }
  return properties;
}

/** The title and texts of a page as Notion takes them. */
export function textProperties(
  page: NotionPage,
  text: { title: string; properties: readonly NotionPageProperty[] },
): Record<string, unknown> {
  const titleName =
    Object.entries(page.properties).find(([, value]) => value.type === "title")?.[0] ?? "title";
  return {
    [titleName]: { title: notionRichText(text.title) },
    ...Object.fromEntries(
      text.properties.map(({ name, text: value }) => [name, { rich_text: notionRichText(value) }]),
    ),
  };
}
