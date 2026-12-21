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

import { WarningCircleIcon } from "@phosphor-icons/react";
import { useEffect, useId, useMemo, useRef, type ReactNode } from "react";
import { useIntl } from "react-intl";

import { cn } from "@/lib/primitives/cn";

import { pluralExamplesFor } from "@/components/content-editor/message-format/content-editor-plural-forms";
import { ContentEditorOutsideTaskBadge } from "@/components/content-editor/segment/content-editor-outside-task-badge";
import { isContentEditorSegmentReadOnly } from "@/components/content-editor/shared/content-editor-segment-read-only";
import type { ContentEditorSegment } from "@/components/content-editor/shared/types";

import { contentEditorPluralFormsMessages as messages } from "./content-editor-plural-forms.messages";
import {
  FORM_FRAME_CLASS_NAME,
  FORM_KEY_CLASS_NAME,
  FORM_LINE_CLASS_NAME,
  PLURAL_FORM_FIELD_ATTRIBUTE,
  SOURCE_LINE_ATTRIBUTE,
  TARGET_LINE_ATTRIBUTE,
  useLevelPluralLines,
} from "./content-editor-plural-forms-condensed";

/*
 * A plural message stored as a key per form, such as an Android `<plurals>` (`files.one`,
 * `files.few`), shown in one grid row: a line per form in the source and target cells, as
 * the condensed ICU plural editor does. Each form is still its own segment: typing writes to
 * that form's segment, and its status, QA and approval stay its own.
 */

// `{name}` and `<b>` (as ICU forms check), plus printf placeholders such as `%d` and `%1$s`.
const KEY_PLURAL_TOKEN_PATTERN = /\{\w+\}|<\/?\w+\/?>|%(?:\d+\$)?[-#+ 0,(]*\d*(?:\.\d+)?[a-zA-Z@]/g;

export type KeyPluralFormFinding = { kind: "empty" } | { kind: "missing-token"; token: string };

export function keyPluralFormTokens(text: string) {
  return [...new Set(text.match(KEY_PLURAL_TOKEN_PATTERN) ?? [])];
}

/**
 * What to flag on each form. Nothing while every form is empty: an untranslated string is
 * not wrong yet.
 */
export function keyPluralFormFindings(
  forms: readonly Pick<ContentEditorSegment, "id" | "sourceText" | "targetText">[],
): Record<string, KeyPluralFormFinding[]> {
  const untranslated = forms.every((form) => form.targetText.trim().length === 0);
  return Object.fromEntries(
    forms.map((form) => {
      if (untranslated) return [form.id, []];
      if (form.targetText.trim().length === 0) return [form.id, [{ kind: "empty" }]];
      const target = new Set(keyPluralFormTokens(form.targetText));
      return [
        form.id,
        keyPluralFormTokens(form.sourceText)
          .filter((token) => !target.has(token))
          .map((token) => ({ kind: "missing-token" as const, token })),
      ];
    }),
  );
}

function useFormExamples(locale: string) {
  return useMemo(() => pluralExamplesFor(locale, "plural"), [locale]);
}

/** The source cell: each form's category and source text, one line per form. */
export function ContentEditorKeyPluralSourceForms({
  forms,
  className,
}: {
  forms: readonly ContentEditorSegment[];
  className?: string;
}) {
  const listRef = useRef<HTMLOListElement>(null);
  useLevelPluralLines(listRef);
  return (
    <ol ref={listRef} className={className} data-slot="plural-source-forms">
      {forms.map((form) => (
        <li
          key={form.id}
          className={FORM_LINE_CLASS_NAME}
          {...{ [SOURCE_LINE_ATTRIBUTE]: form.pluralCategory }}
        >
          <span className={FORM_KEY_CLASS_NAME}>{form.pluralCategory}</span>
          <span className="min-w-0 flex-1 leading-(--editor-line-height) [overflow-wrap:anywhere]">
            {form.sourceText}
          </span>
        </li>
      ))}
    </ol>
  );
}

/**
 * The target cell. Read-only lines until the row is focused, then a field per form. Focusing
 * a field selects its form, so Approve, QA and the string menu act on the form being edited.
 */
export function ContentEditorKeyPluralTargetForms({
  forms,
  locale,
  focusedFormId,
  editable,
  disabled = false,
  framed = false,
  footerActions,
  onFocusForm,
  onFormChange,
}: {
  forms: readonly ContentEditorSegment[];
  locale: string;
  focusedFormId: string;
  editable: boolean;
  disabled?: boolean;
  framed?: boolean;
  footerActions?: ReactNode;
  onFocusForm: (formId: string) => void;
  onFormChange: (formId: string, value: string) => void;
}) {
  const intl = useIntl();
  const findingsId = useId();
  const listRef = useRef<HTMLOListElement>(null);
  const examples = useFormExamples(locale);
  const findings = keyPluralFormFindings(forms);
  const filled = forms.filter((form) => form.targetText.trim().length > 0).length;

  // Keyboard moves between forms select them; keep the caret in the selected form's field.
  useEffect(() => {
    if (!editable) return;
    const field = listRef.current?.querySelector<HTMLTextAreaElement>(
      `[${TARGET_LINE_ATTRIBUTE}="${CSS.escape(
        forms.find((form) => form.id === focusedFormId)?.pluralCategory ?? "",
      )}"] [${PLURAL_FORM_FIELD_ATTRIBUTE}]`,
    );
    if (field && document.activeElement !== field) {
      field.focus({ preventScroll: true });
    }
  }, [editable, focusedFormId, forms]);

  const findingLines = new Map<string, string[]>();
  for (const form of forms) {
    for (const finding of findings[form.id] ?? []) {
      const label =
        finding.kind === "empty"
          ? intl.formatMessage(messages.findingEmpty)
          : intl.formatMessage(messages.findingMissingToken, { token: finding.token });
      findingLines.set(label, [...(findingLines.get(label) ?? []), form.pluralCategory ?? ""]);
    }
  }

  return (
    <div className="space-y-1" data-slot="plural-forms">
      <ol ref={listRef} className={framed ? FORM_FRAME_CLASS_NAME : undefined}>
        {forms.map((form) => {
          const category = form.pluralCategory ?? "";
          const hasError = (findings[form.id]?.length ?? 0) > 0;
          const example = examples.get(category) ?? "";
          return (
            <li
              key={form.id}
              className={FORM_LINE_CLASS_NAME}
              {...{ [TARGET_LINE_ATTRIBUTE]: category }}
            >
              <span className={FORM_KEY_CLASS_NAME} aria-hidden>
                {category}
              </span>
              {editable ? (
                <textarea
                  {...{ [PLURAL_FORM_FIELD_ATTRIBUTE]: "" }}
                  dir="auto"
                  rows={1}
                  value={form.targetText}
                  disabled={disabled || isContentEditorSegmentReadOnly(form)}
                  aria-label={intl.formatMessage(messages.fieldLabel, { form: category })}
                  aria-invalid={hasError}
                  aria-describedby={findingLines.size > 0 ? findingsId : undefined}
                  placeholder={
                    example && !example.includes(".")
                      ? intl.formatMessage(messages.usedFor, { numbers: example })
                      : example
                  }
                  onFocus={() => {
                    if (form.id !== focusedFormId) onFocusForm(form.id);
                  }}
                  onChange={(event) => onFormChange(form.id, event.target.value)}
                  className={cn(
                    "block field-sizing-content min-h-(--editor-line-height) min-w-0 flex-1 resize-none rounded-[2px] bg-background px-1 text-(length:--editor-font-size) leading-(--editor-line-height) [overflow-wrap:anywhere] outline-1 outline-offset-1 outline-ring/40 placeholder:text-muted-foreground focus:outline-ring disabled:cursor-not-allowed",
                    hasError && "outline-destructive",
                  )}
                />
              ) : (
                <span
                  dir="auto"
                  className={cn(
                    "min-w-0 flex-1 leading-(--editor-line-height) [overflow-wrap:anywhere]",
                    form.targetText.trim().length === 0 && "text-muted-foreground",
                  )}
                >
                  {form.targetText.trim().length > 0 ? form.targetText : "—"}
                </span>
              )}
              {editable && form.outsideTask && !form.isLocked ? (
                <ContentEditorOutsideTaskBadge className="h-5 shrink-0 self-center px-1.5 text-[0.625rem]" />
              ) : null}
              <span
                className="flex h-(--editor-line-height) w-3.5 shrink-0 items-center"
                aria-hidden
              >
                {hasError ? <WarningCircleIcon className="size-3.5 text-destructive" /> : null}
              </span>
            </li>
          );
        })}
      </ol>
      {editable ? (
        <>
          {findingLines.size > 0 ? (
            <ul id={findingsId} className="space-y-0.5 text-xs text-destructive">
              {[...findingLines].map(([label, categories]) => (
                <li key={label} className="[overflow-wrap:anywhere]">
                  {intl.formatMessage(messages.formFinding, {
                    form: categories.join(", "),
                    finding: label,
                  })}
                </li>
              ))}
            </ul>
          ) : null}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-muted-foreground tabular-nums">
              {intl.formatMessage(messages.formsFilled, { filled, total: forms.length })}
            </p>
            {footerActions ? <div className="flex items-center gap-2">{footerActions}</div> : null}
          </div>
        </>
      ) : null}
    </div>
  );
}
