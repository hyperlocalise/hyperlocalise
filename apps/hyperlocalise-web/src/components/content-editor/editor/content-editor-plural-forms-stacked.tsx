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
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";

import { contentEditorPluralFormsMessages as messages } from "./content-editor-plural-forms.messages";
import {
  ContentEditorPluralFormFindings,
  ContentEditorPluralFormTokens,
  formatPluralFormExample,
  insertPluralFormToken,
} from "./content-editor-plural-forms-parts";
import type { ContentEditorPluralFormsState } from "./content-editor-plural-forms-state";

/**
 * Stacked plural editor for the Edit string panel and the Visual layout: every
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
        "focus-within:border-ring focus-within:ring-[3px] focus-within:ring-inset focus-within:ring-ring/50",
        disabled && "opacity-60",
      )}
    >
      <Row spacing="1.5u" alignX="spaceBetween" alignY="baseline" width="auto">
        <label htmlFor={fieldId} className="inline-flex items-baseline gap-1.5">
          <Text tagName="span" font="mono" size="xsmall" weight="medium" tone="content">
            {form.key}
          </Text>
          {form.isExact || !form.example ? null : (
            <Text tagName="span" size="xxsmall" tone="subtle" numeric="tabular">
              {formatPluralFormExample(intl, form)}
            </Text>
          )}
        </label>
        {form.isExact ? (
          <Text tagName="span" size="xxsmall" tone="subtle">
            {intl.formatMessage(messages.exactMatch, { number: form.example })}
          </Text>
        ) : null}
      </Row>
      <Text size="small" wrapStyle="pretty" tone="subtle" breakBehavior="anywhere">
        {form.sourceText}
        {form.sourceFromOther ? (
          <span className="ms-1.5 text-2xs text-subtle-foreground">
            ({intl.formatMessage(messages.sourceFromOther, { form: form.key })})
          </span>
        ) : null}
      </Text>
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
          "block field-sizing-content min-h-10 w-full resize-none rounded-lg bg-muted-faint px-3 py-2 text-base [overflow-wrap:anywhere] outline-none placeholder:text-muted-foreground disabled:cursor-not-allowed",
          status === "error" && value.trim().length === 0 && "bg-destructive-muted/40",
        )}
      />
      <Row
        spacing="1u"
        alignX="spaceBetween"
        alignY="center"
        wrap="wrap"
        constrainChildren={false}
        width="auto"
      >
        <ContentEditorPluralFormFindings id={findingsId} findings={findings} />
        <Box pushToEnd minWidth="0">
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
        </Box>
      </Row>
    </li>
  );
}
