"use client";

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
import type { ContentEditorSegment } from "@/packages/strings/describing-strings/string-types";

function pluralCategoriesOf(locale: string) {
  try {
    return new Set<string>(new Intl.PluralRules(locale).resolvedOptions().pluralCategories);
  } catch {
    return new Set<string>(["other"]);
  }
}

/**
 * The forms a language's cell shows. Forms from the source file apply to every language; forms
 * added for target languages (`few` for Polish, HL-1148) only to languages that use them. The
 * source language's categories stand for the file's own forms, as go-svc's
 * `pluralFormAppliesSQL` decides for the queue's language.
 */
export function keyPluralFormsForLocale(
  forms: readonly ContentEditorSegment[],
  locale: string,
  sourceLocale: string,
) {
  const used = pluralCategoriesOf(locale);
  const source = pluralCategoriesOf(sourceLocale);
  const shown = forms.filter((form) => {
    const category = form.pluralCategory ?? "other";
    return used.has(category) || source.has(category);
  });
  return shown.length > 0 ? shown : [...forms];
}

const CLDR_ORDER = ["zero", "one", "two", "few", "many", "other"];

/**
 * A plural's forms with the ones only other target languages use, which the queue leaves
 * out: the `other` form names them. They copy the `other` form's source, as ingest does, and
 * are in CLDR order. Only for showing and editing a row; the row's own forms stay its strings.
 */
export function withOtherLocalePluralForms(
  forms: readonly ContentEditorSegment[],
): ContentEditorSegment[] {
  const other = forms.find((form) => form.otherLocalePluralForms?.length);
  if (!other?.otherLocalePluralForms) return [...forms];
  const have = new Set(forms.map((form) => form.id));
  const added = other.otherLocalePluralForms
    .filter((form) => !have.has(form.id))
    .map((form): ContentEditorSegment => ({
      ...other,
      id: form.id,
      key: form.key,
      pluralCategory: form.pluralCategory,
      targetText: "",
      otherLocalePluralForms: undefined,
      targetStatus: undefined,
    }));
  const rank = (form: ContentEditorSegment) => CLDR_ORDER.indexOf(form.pluralCategory ?? "other");
  return [...forms, ...added].sort((a, b) => rank(a) - rank(b));
}
