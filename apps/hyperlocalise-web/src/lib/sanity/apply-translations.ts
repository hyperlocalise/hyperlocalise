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

import type { SanityTranslationMap } from "./document-json";
import {
  isSanityInternationalizedArray,
  readSanityInternationalizedEntryValue,
  upsertSanityInternationalizedEntry,
} from "./internationalized-array";
import type {
  SanityDocumentRecord,
  SanityFieldObject,
  SanityFieldValue,
} from "./sanity-field-value";
import { hasSanityText } from "./extract-source";
import { isPortableTextBlock, isSanityFieldObject } from "./sanity-field-value";

function isArrayIndex(key: string): boolean {
  return /^\d+$/.test(key);
}

function childAtSegment(current: SanityFieldValue, key: string): SanityFieldValue | undefined {
  if (Array.isArray(current)) {
    if (!isArrayIndex(key)) {
      return undefined;
    }
    return current[Number(key)];
  }
  if (isSanityFieldObject(current)) {
    return current[key];
  }
  return undefined;
}

/** The text the document has in its source language at a segment's field path. */
export function readSanitySourceText(input: {
  document: SanityDocumentRecord;
  i18nMode: "document" | "field";
  sourceSanityLocale: string;
  fieldPath: string;
}): string | null {
  const [field, ...rest] = input.fieldPath.split(".");
  let current: SanityFieldValue | undefined = input.document[field!];
  if (input.i18nMode === "field") {
    current = isSanityInternationalizedArray(current ?? null)
      ? readSanityInternationalizedEntryValue(
          current as SanityFieldValue[],
          input.sourceSanityLocale,
        )
      : undefined;
  }
  for (const key of rest) {
    if (current === undefined || current === null) {
      return null;
    }
    current = childAtSegment(current, key);
  }
  return typeof current === "string" ? current : null;
}

function setAtPath(root: SanityFieldValue, path: string[], value: string): void {
  if (path.length === 0) {
    return;
  }
  let current: SanityFieldValue = root;
  for (let index = 0; index < path.length - 1; index += 1) {
    const next = childAtSegment(current, path[index]!);
    if (next === undefined || next === null) {
      return;
    }
    current = next;
  }
  const lastKey = path[path.length - 1]!;
  if (Array.isArray(current)) {
    if (!isArrayIndex(lastKey)) {
      return;
    }
    const arrayIndex = Number(lastKey);
    if (typeof current[arrayIndex] === "string") {
      current[arrayIndex] = value;
    }
    return;
  }
  if (isSanityFieldObject(current) && typeof current[lastKey] === "string") {
    current[lastKey] = value;
  }
}

function applyToValue(
  value: SanityFieldValue,
  translations: SanityTranslationMap,
): SanityFieldValue {
  const clone = structuredClone(value);
  for (const [key, text] of Object.entries(translations)) {
    if (!key.includes(".")) {
      if (isSanityFieldObject(clone) && typeof clone[key] === "string") {
        clone[key] = text;
      }
      continue;
    }
    setAtPath(clone, key.split("."), text);
  }
  return clone;
}

function applyToDocumentRoot(
  document: SanityFieldObject,
  translations: SanityTranslationMap,
): SanityFieldObject {
  const next = applyToValue(document, translations);
  return isSanityFieldObject(next) ? next : document;
}

function readKey(value: SanityFieldValue): string | null {
  return isSanityFieldObject(value) && typeof value._key === "string" ? value._key : null;
}

/** Items follow the source. One that the translation has too, by its `_key`, keeps what is its own. */
function mergeItems(
  source: SanityFieldValue | undefined,
  target: SanityFieldValue | undefined,
): SanityFieldValue[] {
  const targets = Array.isArray(target) ? target : [];
  return (Array.isArray(source) ? source : []).map((item) => {
    const key = readKey(item);
    const match = key === null ? undefined : targets.find((entry) => readKey(entry) === key);
    return mergeSanityTranslation(item, match);
  });
}

/**
 * The value to write translations onto. Anything with text is built like the source, so that new
 * paragraphs have a place. What holds no text, such as a slug, an image or the address of a link, stays
 * as the translation has it.
 */
export function mergeSanityTranslation(
  source: SanityFieldValue,
  target: SanityFieldValue | undefined,
): SanityFieldValue {
  if (target === undefined || target === null) {
    return source;
  }
  if (Array.isArray(source)) {
    return mergeItems(source, target);
  }
  if (!isSanityFieldObject(source)) {
    return typeof target === typeof source ? target : source;
  }
  if (!isSanityFieldObject(target) || target._type !== source._type) {
    return source;
  }
  if (isPortableTextBlock(source)) {
    return {
      ...source,
      children: mergeItems(source.children, target.children),
      ...(source.markDefs ? { markDefs: mergeItems(source.markDefs, target.markDefs) } : {}),
    };
  }
  if (source._type === "span") {
    return { ...source, text: target.text ?? source.text ?? "" };
  }
  const merged: SanityFieldObject = { ...source };
  for (const [key, value] of Object.entries(target)) {
    const own = source[key];
    merged[key] =
      own !== undefined && hasSanityText(own) ? mergeSanityTranslation(own, value) : value;
  }
  return merged;
}

function fieldLevelLocaleValue(input: {
  existing: SanityFieldValue[];
  map: SanityTranslationMap;
  targetSanityLocale: string;
  sourceSanityLocale?: string;
}): SanityFieldValue {
  if (input.map[""] !== undefined && Object.keys(input.map).length === 1) {
    return input.map[""];
  }

  const targetValue = readSanityInternationalizedEntryValue(
    input.existing,
    input.targetSanityLocale,
  );
  const sourceValue = input.sourceSanityLocale
    ? readSanityInternationalizedEntryValue(input.existing, input.sourceSanityLocale)
    : undefined;
  const template =
    sourceValue === undefined
      ? (targetValue ?? {})
      : mergeSanityTranslation(sourceValue, targetValue);
  return applyToValue(template, input.map);
}

function applyFieldLevelTranslations(input: {
  document: SanityDocumentRecord;
  targetSanityLocale: string;
  sourceSanityLocale?: string;
  translations: SanityTranslationMap;
}): SanityDocumentRecord {
  const clone = structuredClone(input.document) as SanityDocumentRecord;
  const byField = new Map<string, SanityTranslationMap>();
  for (const [key, text] of Object.entries(input.translations)) {
    const dot = key.indexOf(".");
    const field = dot >= 0 ? key.slice(0, dot) : key;
    const suffix = dot >= 0 ? key.slice(dot + 1) : "";
    const bucket = byField.get(field) ?? {};
    if (suffix) {
      bucket[suffix] = text;
    } else {
      bucket[""] = text;
    }
    byField.set(field, bucket);
  }

  for (const [field, map] of byField) {
    const existing = clone[field];
    if (!isSanityInternationalizedArray(existing)) {
      continue;
    }
    const localeValue: SanityFieldValue = fieldLevelLocaleValue({
      existing,
      map,
      targetSanityLocale: input.targetSanityLocale,
      sourceSanityLocale: input.sourceSanityLocale,
    });
    clone[field] = upsertSanityInternationalizedEntry(
      existing,
      input.targetSanityLocale,
      localeValue,
    );
  }

  return clone;
}

export function applySanityTranslationsToDocument(input: {
  document: SanityDocumentRecord;
  i18nMode: "document" | "field";
  targetSanityLocale: string;
  sourceSanityLocale?: string;
  translations: SanityTranslationMap;
}): SanityDocumentRecord {
  if (input.i18nMode === "document") {
    const next = applyToDocumentRoot(input.document, input.translations);
    next.language = input.targetSanityLocale;
    return next;
  }

  return applyFieldLevelTranslations(input);
}
