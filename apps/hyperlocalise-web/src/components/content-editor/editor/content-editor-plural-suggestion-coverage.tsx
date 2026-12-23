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
import { useMemo } from "react";
import { useIntl } from "react-intl";

import { cn } from "@/lib/primitives/cn";

import { pluralSuggestionCoverage } from "@/components/content-editor/message-format/content-editor-plural-forms";

import { contentEditorPluralFormsMessages as messages } from "./content-editor-plural-forms.messages";

/** The plural a suggestion is for: the string's source and the target language. */
export type ContentEditorPluralSuggestionTarget = {
  sourceText: string;
  messageFormat?: string | null;
  locale: string;
};

/**
 * Says which forms a TM match or AI suggestion fills when it lacks forms the target language
 * needs, such as an English-shaped match (`one`, `other`) for Polish. Using it keeps the text
 * of the forms it lacks (`mergePluralSuggestion`). Nothing for any other suggestion.
 */
export function ContentEditorPluralSuggestionCoverage({
  target,
  suggestion,
  className,
}: {
  target?: ContentEditorPluralSuggestionTarget;
  suggestion: string;
  className?: string;
}) {
  const intl = useIntl();
  const coverage = useMemo(
    () =>
      target
        ? pluralSuggestionCoverage(
            target.sourceText,
            target.messageFormat,
            suggestion,
            target.locale,
          )
        : null,
    // eslint-disable-next-line react-hooks/exhaustive-deps -- compares `target` by its fields
    [suggestion, target?.locale, target?.messageFormat, target?.sourceText],
  );
  if (!coverage || coverage.missing.length === 0 || coverage.filled.length === 0) {
    return null;
  }
  const list = (forms: readonly string[]) =>
    intl.formatList(forms, { type: "conjunction", style: "narrow" });
  return (
    <p className={cn("text-xs text-warning [overflow-wrap:anywhere]", className)}>
      {intl.formatMessage(messages.suggestionFillsSomeForms, {
        filled: list(coverage.filled),
        missing: list(coverage.missing),
      })}
    </p>
  );
}
