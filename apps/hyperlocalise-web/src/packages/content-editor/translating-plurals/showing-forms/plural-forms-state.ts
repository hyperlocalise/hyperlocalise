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
import { useEffect, useMemo, useRef, useState } from "react";

import {
  parsePluralMessage,
  pluralFormFindings,
  pluralFormValues,
  pluralFormsFor,
  serializePluralForms,
  type PluralForm,
  type PluralFormFinding,
  type PluralSource,
} from "@/packages/strings/showing-messages/plural-forms";

export type ContentEditorPluralFormsMode = "forms" | "raw";

export type ContentEditorPluralFormsState = {
  /** The language of the translation. */
  locale: string;
  source: PluralSource;
  forms: PluralForm[];
  values: Readonly<Record<string, string>>;
  setFormValue: (key: string, text: string) => void;
  findings: Readonly<Record<string, PluralFormFinding[]>>;
  mode: ContentEditorPluralFormsMode;
  setMode: (mode: ContentEditorPluralFormsMode) => void;
  /** Whether the current target can be shown as fields, so the Forms view can open. */
  canShowForms: boolean;
  filledCount: number;
  errorCount: number;
};

/**
 * Per-form editing for a plural source. Null when the source is not a lone plural, so the
 * caller keeps the raw editor. The saved target stays the single source of truth: each form
 * edit writes the whole ICU message through `onChange`, and an outside change (Copy source,
 * a TM match, an AI suggestion, Clear) is read back into the fields.
 */
export function useContentEditorPluralForms({
  sourceText,
  messageFormat,
  value,
  locale,
  onChange,
}: {
  sourceText: string;
  messageFormat?: string | null;
  value: string;
  locale: string;
  onChange: (value: string) => void;
}): ContentEditorPluralFormsState | null {
  const source = useMemo(
    () => parsePluralMessage(sourceText, messageFormat),
    [messageFormat, sourceText],
  );
  const forms = useMemo(() => (source ? pluralFormsFor(source, locale) : []), [locale, source]);
  const parsedValue = useMemo(
    () => (source ? pluralFormValues(value, source, forms) : null),
    [forms, source, value],
  );

  const [values, setValues] = useState<Record<string, string>>(() => parsedValue ?? {});
  const [mode, setModeState] = useState<ContentEditorPluralFormsMode>(() =>
    parsedValue === null ? "raw" : "forms",
  );
  const lastWritten = useRef(value);

  // Read outside changes back into the fields; our own writes come back unchanged.
  useEffect(() => {
    if (value === lastWritten.current) {
      return;
    }
    lastWritten.current = value;
    if (parsedValue === null) {
      setModeState("raw");
      return;
    }
    setValues(parsedValue);
  }, [parsedValue, value]);

  if (!source) {
    return null;
  }

  function setFormValue(key: string, text: string) {
    if (!source) {
      return;
    }
    const next = { ...values, [key]: text };
    setValues(next);
    const message = serializePluralForms(source, forms, next);
    lastWritten.current = message;
    onChange(message);
  }

  function setMode(next: ContentEditorPluralFormsMode) {
    if (next === "forms") {
      if (parsedValue === null) {
        return;
      }
      setValues(parsedValue);
    }
    setModeState(next);
  }

  // An untranslated string isn't wrong yet: flag empty forms once one form has text.
  const isUntranslated = forms.every((form) => (values[form.key] ?? "").trim().length === 0);
  const findings = Object.fromEntries(
    forms.map((form) => [
      form.key,
      isUntranslated ? [] : pluralFormFindings(form, values[form.key] ?? ""),
    ]),
  );

  return {
    locale,
    source,
    forms,
    values,
    setFormValue,
    findings,
    mode,
    setMode,
    canShowForms: parsedValue !== null,
    filledCount: forms.filter((form) => (values[form.key] ?? "").trim().length > 0).length,
    errorCount: Object.values(findings)
      .flat()
      .filter((finding) => finding.severity === "error").length,
  };
}
