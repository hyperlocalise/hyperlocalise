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
import { useEffect, useId, useLayoutEffect, useMemo, useRef, type ReactNode } from "react";
import { useIntl } from "react-intl";

import { cn } from "@/lib/primitives/cn";

import {
  parsePluralMessage,
  pluralFormStatus,
  pluralFormsFor,
} from "@/components/content-editor/message-format/content-editor-plural-forms";
import { List } from "@/components/ui/list";
import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

import { contentEditorPluralFormsMessages as messages } from "./content-editor-plural-forms.messages";
import {
  ContentEditorPluralFormsModeToggle,
  ContentEditorPluralRawOnlyHint,
  formatPluralFormExample,
  formatPluralFormFinding,
} from "./content-editor-plural-forms-parts";
import type { ContentEditorPluralFormsState } from "./content-editor-plural-forms-state";

/*
 * Condensed plural editor for grid rows (Side by side, Grid + context, Review) and the
 * All languages cell. One line per form: the source cell lists the source forms and the
 * target cell the fields. Both wrap long text, and the source cell levels each pair of
 * lines to the taller one, so a form's source and translation always start side by side.
 */

/** Match the padding of the source card, including the border. */
export const FORM_FRAME_CLASS_NAME =
  "rounded-lg border border-border bg-background px-2.5 py-1.5 text-(length:--editor-font-size)";
export const FORM_LINE_CLASS_NAME =
  "flex min-h-[calc(var(--editor-line-height)+0.5rem)] min-w-0 items-start gap-2 py-1";
export const FORM_KEY_CLASS_NAME =
  "w-10 shrink-0 font-mono text-2xs leading-(--editor-line-height) text-muted-foreground";
/** Pairs a source form line with its target line, so the two can be levelled. */
export const SOURCE_LINE_ATTRIBUTE = "data-plural-source-line";
export const TARGET_LINE_ATTRIBUTE = "data-plural-target-line";

/** Marks a plural field, so a surrounding cell editor lets Tab move between forms. */
export const PLURAL_FORM_FIELD_ATTRIBUTE = "data-plural-form-field";

export function ContentEditorPluralFormsCondensed({
  state,
  disabled = false,
  framed = false,
  autoFocus = false,
  className,
  footerActions,
  renderRaw,
}: {
  state: ContentEditorPluralFormsState;
  disabled?: boolean;
  framed?: boolean;
  autoFocus?: boolean;
  className?: string;
  footerActions?: ReactNode;
  renderRaw: () => ReactNode;
}) {
  const intl = useIntl();
  const findingsId = useId();
  const listRef = useRef<HTMLOListElement>(null);
  // Opens on the first form still to translate, or the first form.
  useEffect(() => {
    if (!autoFocus) return;
    const fields = [
      ...(listRef.current?.querySelectorAll<HTMLTextAreaElement>(
        `[${PLURAL_FORM_FIELD_ATTRIBUTE}]`,
      ) ?? []),
    ];
    (fields.find((field) => field.value.trim().length === 0) ?? fields[0])?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the cell opens
  }, []);

  // One line per kind of finding, naming its forms: "Missing plural form: many, other".
  const findingLines = new Map<string, { forms: string[]; error: boolean }>();
  for (const form of state.forms) {
    for (const finding of state.findings[form.key] ?? []) {
      const label = formatPluralFormFinding(intl, finding);
      const line = findingLines.get(label) ?? { forms: [], error: false };
      line.forms.push(form.key);
      line.error ||= finding.severity === "error";
      findingLines.set(label, line);
    }
  }
  const showFindings = state.mode === "forms" && findingLines.size > 0;

  return (
    <div className={cn("space-y-1", className)} data-slot="plural-forms">
      {state.mode === "forms" ? (
        <ol ref={listRef} className={framed ? FORM_FRAME_CLASS_NAME : undefined}>
          {state.forms.map((form) => {
            const value = state.values[form.key] ?? "";
            const status = pluralFormStatus(state.findings[form.key] ?? []);
            return (
              <li
                key={form.key}
                className={FORM_LINE_CLASS_NAME}
                {...{ [TARGET_LINE_ATTRIBUTE]: form.key }}
              >
                <Tooltip>
                  <TooltipTrigger render={<span className={FORM_KEY_CLASS_NAME} aria-hidden />}>
                    {form.key}
                  </TooltipTrigger>
                  <TooltipContent>{form.sourceText}</TooltipContent>
                </Tooltip>
                <textarea
                  {...{ [PLURAL_FORM_FIELD_ATTRIBUTE]: "" }}
                  dir="auto"
                  rows={1}
                  value={value}
                  disabled={disabled}
                  aria-label={intl.formatMessage(messages.fieldLabel, { form: form.key })}
                  aria-invalid={status === "error"}
                  aria-describedby={showFindings ? findingsId : undefined}
                  placeholder={formatPluralFormExample(intl, form)}
                  onChange={(event) => state.setFormValue(form.key, event.target.value)}
                  className={cn(
                    "block field-sizing-content min-h-(--editor-line-height) min-w-0 flex-1 resize-none rounded-xs bg-background px-1 text-(length:--editor-font-size) leading-(--editor-line-height) [overflow-wrap:anywhere] outline-1 outline-offset-1 outline-ring/40 placeholder:text-muted-foreground focus:outline-ring disabled:cursor-not-allowed",
                    status === "error" && "outline-destructive",
                  )}
                />
                <span
                  className="flex h-(--editor-line-height) w-3.5 shrink-0 items-center"
                  aria-hidden
                >
                  {status === "ok" ? null : (
                    <WarningCircleIcon
                      className={cn(
                        "size-3.5",
                        status === "error" ? "text-destructive" : "text-warning",
                      )}
                    />
                  )}
                </span>
              </li>
            );
          })}
        </ol>
      ) : (
        <>
          {renderRaw()}
          <ContentEditorPluralRawOnlyHint state={state} />
        </>
      )}

      {showFindings ? (
        <List id={findingsId} size="xsmall" spacing="0.25u">
          {[...findingLines].map(([label, line]) => (
            <li
              key={label}
              className={cn(
                "[overflow-wrap:anywhere]",
                line.error ? "text-destructive" : "text-warning",
              )}
            >
              {intl.formatMessage(messages.formFinding, {
                form: line.forms.join(", "),
                finding: label,
              })}
            </li>
          ))}
        </List>
      ) : null}
      <Row
        spacing="1u"
        alignX="spaceBetween"
        alignY="center"
        wrap="wrap"
        constrainChildren={false}
        width="auto"
      >
        <Text size="xsmall" tone="subtle" numeric="tabular">
          {intl.formatMessage(messages.formsFilled, {
            filled: state.filledCount,
            total: state.forms.length,
          })}
        </Text>
        <Row spacing="1u" alignY="center" width="auto">
          <ContentEditorPluralFormsModeToggle state={state} disabled={disabled} />
          {footerActions}
        </Row>
      </Row>
    </div>
  );
}

/**
 * Gives each source line and its target line the height of the taller one. Runs on the
 * focused row only, whenever the row changes size (typing that wraps, a resized pane).
 */
export function useLevelPluralLines(listRef: React.RefObject<HTMLOListElement | null>) {
  useLayoutEffect(() => {
    const row = listRef.current?.closest<HTMLElement>("[data-segment-row]");
    if (!row) return;
    const level = () => {
      const sources = row.querySelectorAll<HTMLElement>(`[${SOURCE_LINE_ATTRIBUTE}]`);
      for (const source of sources) {
        const key = source.getAttribute(SOURCE_LINE_ATTRIBUTE);
        const target = row.querySelector<HTMLElement>(
          `[${TARGET_LINE_ATTRIBUTE}="${CSS.escape(key ?? "")}"]`,
        );
        source.style.minHeight = "";
        if (!target) continue;
        target.style.minHeight = "";
        const height = `${Math.max(source.offsetHeight, target.offsetHeight)}px`;
        source.style.minHeight = height;
        target.style.minHeight = height;
      }
    };
    level();
    const observer = new ResizeObserver(level);
    observer.observe(row);
    return () => observer.disconnect();
  }, [listRef]);
}

/**
 * The source cell's half of a condensed plural: one line per target form with the source
 * text it translates. Null when the source is not a lone plural.
 */
export function ContentEditorPluralSourceForms({
  sourceText,
  messageFormat,
  locale,
  className,
}: {
  sourceText: string;
  messageFormat?: string | null;
  locale: string;
  className?: string;
}) {
  const intl = useIntl();
  const listRef = useRef<HTMLOListElement>(null);
  useLevelPluralLines(listRef);
  const forms = useMemo(() => {
    const source = parsePluralMessage(sourceText, messageFormat);
    return source ? pluralFormsFor(source, locale) : null;
  }, [locale, messageFormat, sourceText]);
  if (!forms) {
    return null;
  }
  return (
    <ol ref={listRef} className={className} data-slot="plural-source-forms">
      {forms.map((form) => (
        <Tooltip key={form.key} disabled={!form.sourceFromOther}>
          <TooltipTrigger
            render={
              <li className={FORM_LINE_CLASS_NAME} {...{ [SOURCE_LINE_ATTRIBUTE]: form.key }} />
            }
          >
            <span className={FORM_KEY_CLASS_NAME}>{form.key}</span>
            <span
              className={cn(
                "min-w-0 flex-1 leading-(--editor-line-height) [overflow-wrap:anywhere]",
                form.sourceFromOther && "text-muted-foreground",
              )}
            >
              {form.sourceText}
            </span>
          </TooltipTrigger>
          <TooltipContent>
            {form.sourceFromOther
              ? intl.formatMessage(messages.sourceFromOther, { form: form.key })
              : undefined}
          </TooltipContent>
        </Tooltip>
      ))}
    </ol>
  );
}
