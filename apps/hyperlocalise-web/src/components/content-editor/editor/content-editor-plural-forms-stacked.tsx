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
import { useId, useRef } from "react";
import { useIntl } from "react-intl";

import { cn } from "@/lib/primitives/cn";

import {
  pluralFormStatus,
  type PluralForm,
} from "@/components/content-editor/message-format/content-editor-plural-forms";

import { contentEditorPluralFormsMessages as messages } from "./content-editor-plural-forms.messages";
import {
  ContentEditorPluralFormFindings,
  ContentEditorPluralFormTokens,
  formatPluralFormExample,
  insertPluralFormToken,
} from "./content-editor-plural-forms-parts";
import type { ContentEditorPluralFormsState } from "./content-editor-plural-forms-state";

/**
 * Stacked plural editor for the Edit string panel and the Focus and Visual layouts: every
 * form is a card, its source text above its field, so all forms stay in view.
 */
export function ContentEditorPluralFormsStacked({
  state,
  disabled = false,
}: {
  state: ContentEditorPluralFormsState;
  disabled?: boolean;
}) {
  return (
    <ol className="space-y-3" data-slot="plural-forms">
      {state.forms.map((form) => (
        <StackedForm key={form.key} form={form} state={state} disabled={disabled} />
      ))}
    </ol>
  );
}

function StackedForm({
  form,
  state,
  disabled,
}: {
  form: PluralForm;
  state: ContentEditorPluralFormsState;
  disabled: boolean;
}) {
  const intl = useIntl();
  const fieldRef = useRef<HTMLTextAreaElement>(null);
  const fieldId = useId();
  const findingsId = useId();
  const value = state.values[form.key] ?? "";
  const findings = state.findings[form.key] ?? [];
  const status = pluralFormStatus(findings);

  return (
    <li
      className={cn(
        "min-w-0 space-y-2 rounded-2xl border bg-background p-3 shadow-resting",
        status === "error" ? "border-destructive-border" : "border-border",
        "focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/50",
        disabled && "opacity-60",
      )}
    >
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor={fieldId} className="inline-flex items-baseline gap-1.5">
          <span className="font-mono text-xs font-medium text-foreground">{form.key}</span>
          {form.isExact || !form.example ? null : (
            <span className="text-[11px] text-muted-foreground tabular-nums">
              {formatPluralFormExample(intl, form)}
            </span>
          )}
        </label>
        {form.isExact ? (
          <span className="text-[11px] text-muted-foreground">
            {intl.formatMessage(messages.exactMatch, { number: form.example })}
          </span>
        ) : null}
      </div>
      <p className="text-sm text-pretty text-muted-foreground [overflow-wrap:anywhere]">
        {form.sourceText}
        {form.sourceFromOther ? (
          <span className="ms-1.5 text-[11px] text-subtle-foreground">
            ({intl.formatMessage(messages.sourceFromOther, { form: form.key })})
          </span>
        ) : null}
      </p>
      <textarea
        id={fieldId}
        ref={fieldRef}
        dir="auto"
        rows={1}
        value={value}
        disabled={disabled}
        aria-label={intl.formatMessage(messages.fieldLabel, { form: form.key })}
        placeholder={intl.formatMessage(messages.fieldPlaceholder, { form: form.key })}
        aria-invalid={status === "error"}
        aria-describedby={findings.length > 0 ? findingsId : undefined}
        onChange={(event) => state.setFormValue(form.key, event.target.value)}
        className={cn(
          "block field-sizing-content min-h-10 w-full resize-none rounded-lg bg-muted/50 px-3 py-2 text-base [overflow-wrap:anywhere] outline-none placeholder:text-muted-foreground disabled:cursor-not-allowed",
          status === "error" && value.trim().length === 0 && "bg-destructive-muted/40",
        )}
      />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <ContentEditorPluralFormFindings id={findingsId} findings={findings} />
        <div className="ms-auto min-w-0">
          <ContentEditorPluralFormTokens
            sourceText={form.sourceText}
            value={value}
            disabled={disabled}
            onInsert={(token) =>
              insertPluralFormToken(fieldRef.current, value, token, (next) =>
                state.setFormValue(form.key, next),
              )
            }
          />
        </div>
      </div>
    </li>
  );
}
