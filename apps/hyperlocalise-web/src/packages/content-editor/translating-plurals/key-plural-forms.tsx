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

import { insertTagsOnKey } from "@/packages/content-editor/writing-translations/insert-tags-textarea";
import { switchLetterCaseOnKey } from "@/packages/content-editor/writing-translations/letter-case-textarea";
import { NoValue } from "@/components/ui/no-value";
import { contentLang } from "@/lib/i18n/content-language";
import { MessageText } from "@/packages/strings/showing-messages/message-text";
import { WarningCircleIcon } from "@phosphor-icons/react";
import { useEffect, useId, useMemo, useRef, type ReactNode } from "react";
import { observer } from "mobx-react-lite";
import { useIntl, type IntlShape } from "react-intl";

import { cn } from "@/lib/primitives/cn";

import { pluralExamplesFor } from "@/packages/strings/showing-messages/plural-forms";
import { ContentEditorChangedSource } from "@/packages/content-editor/working-together/conflict-notice";
import { ContentEditorPresenceField } from "@/packages/content-editor/working-together/presence-field";
import { ContentEditorOutsideTaskBadge } from "@/packages/strings/describing-strings/outside-task-badge";
import { stringOverLimit } from "@/packages/strings/describing-strings/length-limit";
import { isContentEditorSegmentReadOnly } from "@/packages/strings/describing-strings/read-only";
import type { ContentEditorSegment } from "@/packages/strings/describing-strings/string-types";
import { List } from "@/components/ui/list";
import { Rows } from "@/components/ui/layout/rows";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";

import { contentEditorPluralFormsMessages as messages } from "./plural-forms.messages";
import {
  ContentEditorPluralFormTokens,
  insertPluralFormToken,
} from "./showing-forms/plural-forms-parts";
import { PLURAL_FIELD_OVER_MARKS, PluralFormLimit } from "./showing-forms/plural-form-limit";
import { STACKED_FIELD_TEXT_CLASS_NAME } from "./showing-forms/plural-forms-stacked";
import {
  CONDENSED_FIELD_TEXT_CLASS_NAME,
  PluralFormCard,
  PluralFormKey,
  PluralFormLine,
  PluralFormLines,
  PluralFormStatusIcon,
  PluralFormText,
  TARGET_LINE_ATTRIBUTE,
  useLevelPluralLines,
} from "./showing-forms/plural-forms-condensed";
import { PLURAL_FORM_FIELD_ATTRIBUTE } from "./plural-form-field";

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

function formatKeyPluralFinding(intl: IntlShape, finding: KeyPluralFormFinding) {
  return finding.kind === "empty"
    ? intl.formatMessage(messages.findingEmpty)
    : intl.formatMessage(messages.findingMissingToken, { token: finding.token });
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
    <PluralFormLines ref={listRef} className={className} data-slot="plural-source-forms">
      {forms.map((form) => (
        <PluralFormLine key={form.id} side="source" formKey={form.pluralCategory ?? ""}>
          <PluralFormKey>{form.pluralCategory}</PluralFormKey>
          <PluralFormText lang={contentLang(form.sourceLocale)}>
            <ContentEditorChangedSource
              segmentId={form.id}
              sourceLocale={form.sourceLocale}
              targetLocale={form.targetLocale}
            >
              <MessageText text={form.sourceText} />
            </ContentEditorChangedSource>
          </PluralFormText>
        </PluralFormLine>
      ))}
    </PluralFormLines>
  );
}

/**
 * The target cell. Read-only lines until the row is focused, then a field per form. Focusing
 * a field selects its form, so Approve, QA and the string menu act on the form being edited.
 */
export const ContentEditorKeyPluralTargetForms = observer(
  function ContentEditorKeyPluralTargetForms({
    forms,
    locale,
    focusedFormId,
    editable,
    disabled = false,
    framed = false,
    footerActions,
    notes,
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
    /** As on `ContentEditorPresenceField`. */
    notes?: "all" | "writers" | "none";
    onFocusForm: (formId: string) => void;
    onFormChange: (formId: string, value: string) => void;
  }) {
    // These read `forms` in place: the React Compiler would cache on the array and go stale.
    "use no memo";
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
        const label = formatKeyPluralFinding(intl, finding);
        findingLines.set(label, [...(findingLines.get(label) ?? []), form.pluralCategory ?? ""]);
      }
    }

    return (
      <Rows spacing="0.5u" data-slot="plural-forms">
        <PluralFormLines ref={listRef} framed={framed}>
          {forms.map((form) => {
            const category = form.pluralCategory ?? "";
            const hasError = (findings[form.id]?.length ?? 0) > 0;
            const example = examples.get(category) ?? "";
            return (
              <PluralFormLine key={form.id} side="target" formKey={category}>
                <PluralFormKey aria-hidden>{category}</PluralFormKey>
                {editable ? (
                  <ContentEditorPresenceField
                    segmentIds={[form.id]}
                    targetLocale={locale}
                    notes={notes}
                    className="min-w-0 flex-1"
                  >
                    <PluralFormLimit
                      locale={form.targetLocale}
                      value={form.targetText}
                      maxLength={form.maxLength}
                      fieldClassName={CONDENSED_FIELD_TEXT_CLASS_NAME}
                    >
                      <textarea
                        {...{ [PLURAL_FORM_FIELD_ATTRIBUTE]: "" }}
                        dir="auto"
                        lang={contentLang(locale)}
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
                        onKeyDown={(event) => {
                          if (switchLetterCaseOnKey(event, { locale })) return;
                          insertTagsOnKey(event, form);
                        }}
                        className={cn(
                          CONDENSED_FIELD_TEXT_CLASS_NAME,
                          "block field-sizing-content min-h-(--editor-line-height) w-full min-w-0 flex-1 resize-none outline-1 outline-ring/40 placeholder:text-muted-foreground focus:outline-ring disabled:cursor-not-allowed",
                          form.maxLength && PLURAL_FIELD_OVER_MARKS,
                          hasError && "outline-destructive",
                        )}
                      />
                    </PluralFormLimit>
                  </ContentEditorPresenceField>
                ) : (
                  <PluralFormText
                    dir="auto"
                    lang={contentLang(locale)}
                    subtle={form.targetText.trim().length === 0}
                  >
                    {form.targetText.trim().length > 0 ? (
                      <MessageText
                        text={form.targetText}
                        source={form.sourceText}
                        overLimit={stringOverLimit(form)}
                      />
                    ) : (
                      <NoValue />
                    )}
                  </PluralFormText>
                )}
                {editable && form.outsideTask && !form.isLocked ? (
                  <ContentEditorOutsideTaskBadge size="sm" />
                ) : null}
                <PluralFormStatusIcon status={hasError ? "error" : "ok"} />
              </PluralFormLine>
            );
          })}
        </PluralFormLines>
        {editable ? (
          <>
            {findingLines.size > 0 ? (
              <Box textTone="critical">
                <List id={findingsId} size="xsmall" spacing="0.25u">
                  {[...findingLines].map(([label, categories]) => (
                    <Text tagName="li" key={label} breakBehavior="anywhere" size="inherit">
                      {intl.formatMessage(messages.formFinding, {
                        form: intl.formatList(categories, { type: "unit" }),
                        finding: label,
                      })}
                    </Text>
                  ))}
                </List>
              </Box>
            ) : null}
            <Row
              spacing="1u"
              alignX="spaceBetween"
              alignY="center"
              wrap="wrap"
              constrainChildren={false}
            >
              <Text size="xsmall" tone="subtle" numeric="tabular">
                {intl.formatMessage(messages.formsFilled, { filled, total: forms.length })}
              </Text>
              {footerActions ? (
                <Row spacing="1u" alignY="center" width="auto">
                  {footerActions}
                </Row>
              ) : null}
            </Row>
          </>
        ) : null}
      </Rows>
    );
  },
);

/**
 * The Edit string panel's layout: a card per form with its source text above its field, as
 * the stacked ICU plural editor shows them. Focusing a field selects its form, so Approve, QA
 * and the string menu act on the form being edited.
 */
export const ContentEditorKeyPluralStackedForms = observer(
  function ContentEditorKeyPluralStackedForms({
    forms,
    locale,
    focusedFormId,
    disabled = false,
    onFocusForm,
    onFormChange,
  }: {
    forms: readonly ContentEditorSegment[];
    locale: string;
    focusedFormId: string;
    disabled?: boolean;
    onFocusForm: (formId: string) => void;
    onFormChange: (formId: string, value: string) => void;
  }) {
    // These read `forms` in place: the React Compiler would cache on the array and go stale.
    "use no memo";
    const intl = useIntl();
    const examples = useFormExamples(locale);
    const findings = keyPluralFormFindings(forms);
    const filled = forms.filter((form) => form.targetText.trim().length > 0).length;
    return (
      <Rows spacing="1.5u" data-slot="plural-forms">
        <Text size="xsmall" tone="subtle" numeric="tabular">
          {intl.formatMessage(messages.formsFilled, { filled, total: forms.length })}
        </Text>
        <List ordered spacing="1.5u">
          {forms.map((form) => (
            <KeyPluralStackedForm
              key={form.id}
              form={form}
              example={examples.get(form.pluralCategory ?? "") ?? ""}
              findings={findings[form.id] ?? []}
              isFocused={form.id === focusedFormId}
              disabled={disabled || isContentEditorSegmentReadOnly(form)}
              onFocus={() => {
                if (form.id !== focusedFormId) onFocusForm(form.id);
              }}
              onChange={(value) => onFormChange(form.id, value)}
            />
          ))}
        </List>
      </Rows>
    );
  },
);

const KeyPluralStackedForm = observer(function KeyPluralStackedForm({
  form,
  example,
  findings,
  isFocused,
  disabled,
  onFocus,
  onChange,
}: {
  form: ContentEditorSegment;
  example: string;
  findings: readonly KeyPluralFormFinding[];
  isFocused: boolean;
  disabled: boolean;
  onFocus: () => void;
  onChange: (value: string) => void;
}) {
  const intl = useIntl();
  const fieldRef = useRef<HTMLTextAreaElement>(null);
  const fieldId = useId();
  const findingsId = useId();
  const category = form.pluralCategory ?? "";
  const hasError = findings.length > 0;

  // The selected form keeps the caret, such as an empty form Approve moved to.
  useEffect(() => {
    const field = fieldRef.current;
    if (isFocused && field && !disabled && document.activeElement !== field) {
      field.focus({ preventScroll: false });
    }
  }, [disabled, isFocused]);

  return (
    <PluralFormCard hasError={hasError} disabled={disabled}>
      <Row spacing="1.5u" alignX="spaceBetween" alignY="baseline" width="auto">
        <label htmlFor={fieldId} className="inline-flex items-baseline gap-1.5">
          <Text tagName="span" font="mono" size="xsmall" weight="medium" tone="content">
            {category}
          </Text>
          {example ? (
            <Text tagName="span" size="xxsmall" tone="subtle" numeric="tabular">
              {example.includes(".")
                ? example
                : intl.formatMessage(messages.usedFor, { numbers: example })}
            </Text>
          ) : null}
        </label>
        {form.outsideTask && !form.isLocked ? <ContentEditorOutsideTaskBadge size="sm" /> : null}
      </Row>
      <Text
        size="small"
        wrapStyle="pretty"
        tone="subtle"
        breakBehavior="anywhere"
        lang={contentLang(form.sourceLocale)}
      >
        <MessageText text={form.sourceText} />
      </Text>
      <ContentEditorPresenceField segmentIds={[form.id]} targetLocale={form.targetLocale}>
        <PluralFormLimit
          locale={form.targetLocale}
          value={form.targetText}
          maxLength={form.maxLength}
          fieldClassName={STACKED_FIELD_TEXT_CLASS_NAME}
        >
          <textarea
            id={fieldId}
            {...{ [PLURAL_FORM_FIELD_ATTRIBUTE]: "" }}
            ref={fieldRef}
            dir="auto"
            lang={contentLang(form.targetLocale)}
            rows={1}
            value={form.targetText}
            disabled={disabled}
            aria-label={intl.formatMessage(messages.fieldLabel, { form: category })}
            placeholder={intl.formatMessage(messages.fieldPlaceholder, { form: category })}
            aria-invalid={hasError}
            aria-describedby={hasError ? findingsId : undefined}
            onFocus={onFocus}
            onChange={(event) => onChange(event.target.value)}
            onKeyDown={(event) => {
              if (switchLetterCaseOnKey(event, { locale: form.targetLocale })) return;
              insertTagsOnKey(event, form);
            }}
            className={cn(
              STACKED_FIELD_TEXT_CLASS_NAME,
              "block field-sizing-content min-h-10 w-full resize-none outline-none placeholder:text-muted-foreground disabled:cursor-not-allowed",
              form.maxLength && PLURAL_FIELD_OVER_MARKS,
              hasError && form.targetText.trim().length === 0 && "bg-destructive-muted/40",
            )}
          />
        </PluralFormLimit>
      </ContentEditorPresenceField>
      <Row
        spacing="1u"
        alignX="spaceBetween"
        alignY="center"
        wrap="wrap"
        constrainChildren={false}
        width="auto"
      >
        {hasError ? (
          <Row
            tagName="ul"
            id={findingsId}
            spacing="1.5u"
            spacingY="0.5u"
            wrap="wrap"
            constrainChildren={false}
            width="auto"
          >
            {findings.map((finding) => (
              <Box
                tagName="li"
                key={
                  finding.kind === "missing-token"
                    ? `${finding.kind}-${finding.token}`
                    : finding.kind
                }
                display="inline-flex"
                alignY="center"
                spacing="0.5u"
                textSize="xsmall"
                textTone="critical"
              >
                <WarningCircleIcon className="size-3.5 shrink-0" aria-hidden />
                {formatKeyPluralFinding(intl, finding)}
              </Box>
            ))}
          </Row>
        ) : null}
        <Box pushToEnd minWidth="0">
          <ContentEditorPluralFormTokens
            sourceText={form.sourceText}
            tokens={keyPluralFormTokens(form.sourceText)}
            value={form.targetText}
            disabled={disabled}
            onInsert={(token) => {
              onFocus();
              insertPluralFormToken(fieldRef.current, form.targetText, token, onChange);
            }}
          />
        </Box>
      </Row>
    </PluralFormCard>
  );
});
