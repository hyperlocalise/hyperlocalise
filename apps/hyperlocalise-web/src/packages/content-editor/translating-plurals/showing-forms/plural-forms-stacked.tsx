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
import { contentLang } from "@/lib/i18n/content-language";
import { MessageText } from "@/packages/strings/showing-messages/message-text";
import { useId, useRef } from "react";
import { useIntl } from "react-intl";

import { cn } from "@/lib/primitives/cn";

import {
  pluralFormStatus,
  type PluralForm,
} from "@/packages/strings/showing-messages/plural-forms";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";

import { PLURAL_FORM_FIELD_ATTRIBUTE } from "@/packages/content-editor/translating-plurals/plural-form-field";
import { contentEditorPluralFormsMessages as messages } from "@/packages/content-editor/translating-plurals/plural-forms.messages";
import {
  ContentEditorPluralFormFindings,
  ContentEditorPluralFormTokens,
  formatPluralFormExample,
  insertPluralFormToken,
} from "./plural-forms-parts";
import { insertTagsOnKey } from "@/packages/content-editor/writing-translations/insert-tags-textarea";
import { switchLetterCaseOnKey } from "@/packages/content-editor/writing-translations/letter-case-textarea";
import { PluralFormCard, PluralFormSource } from "./plural-forms-condensed";
import { PLURAL_FIELD_OVER_MARKS, PluralFormLimit } from "./plural-form-limit";
import type { ContentEditorPluralFormsState } from "./plural-forms-state";

/**
 * Stacked plural editor for the Edit string panel and the Visual layout: every
 * form is a card, its source text above its field, so all forms stay in view.
 */
/** What a stacked form field looks like: white to write in, grey when nobody can change it. */
export function stackedFieldClassName(disabled: boolean) {
  return cn(
    "rounded-lg border border-border px-3 py-2 text-base [overflow-wrap:anywhere]",
    disabled ? "bg-muted-opaque" : "bg-background",
  );
}

export function ContentEditorPluralFormsStacked({
  state,
  maxLength,
  disabled = false,
}: {
  state: ContentEditorPluralFormsState;
  maxLength?: number | null;
  disabled?: boolean;
}) {
  return (
    <ol className="space-y-3" data-slot="plural-forms">
      {state.forms.map((form) => (
        <StackedForm
          key={form.key}
          form={form}
          state={state}
          maxLength={maxLength}
          disabled={disabled}
        />
      ))}
    </ol>
  );
}

function StackedForm({
  form,
  state,
  maxLength,
  disabled,
}: {
  form: PluralForm;
  state: ContentEditorPluralFormsState;
  maxLength?: number | null;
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
    <PluralFormCard hasError={status === "error"} disabled={disabled}>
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
      <PluralFormSource>
        <MessageText text={form.sourceText} />
        {form.sourceFromOther ? (
          <Text tagName="span" size="xxsmall" tone="subtle">
            {" "}
            ({intl.formatMessage(messages.sourceFromOther, { form: form.key })})
          </Text>
        ) : null}
      </PluralFormSource>
      <PluralFormLimit
        locale={state.locale}
        value={value}
        maxLength={maxLength}
        fieldClassName={stackedFieldClassName(disabled)}
      >
        <textarea
          id={fieldId}
          {...{ [PLURAL_FORM_FIELD_ATTRIBUTE]: "" }}
          ref={fieldRef}
          dir="auto"
          lang={contentLang(state.locale)}
          rows={1}
          value={value}
          disabled={disabled}
          aria-label={intl.formatMessage(messages.fieldLabel, { form: form.key })}
          placeholder={intl.formatMessage(messages.fieldPlaceholder, { form: form.key })}
          aria-invalid={status === "error"}
          aria-describedby={findings.length > 0 ? findingsId : undefined}
          onChange={(event) => state.setFormValue(form.key, event.target.value)}
          onKeyDown={(event) => {
            if (switchLetterCaseOnKey(event, { locale: state.locale })) return;
            insertTagsOnKey(event, { sourceText: form.sourceText, isPluralForm: true });
          }}
          className={cn(
            stackedFieldClassName(disabled),
            "block field-sizing-content min-h-10 w-full resize-none outline-none placeholder:text-muted-foreground disabled:cursor-not-allowed",
            maxLength && PLURAL_FIELD_OVER_MARKS,
            status === "error" && value.trim().length === 0 && "bg-destructive-muted/40",
          )}
        />
      </PluralFormLimit>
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
    </PluralFormCard>
  );
}
