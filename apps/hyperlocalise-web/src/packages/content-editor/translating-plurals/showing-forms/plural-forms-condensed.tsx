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
import { contentLang } from "@/lib/i18n/content-language";
import { WarningCircleIcon } from "@phosphor-icons/react";
import { useEffect, useId, useLayoutEffect, useRef, type ReactNode } from "react";
import { useIntl } from "react-intl";

import { cn } from "@/lib/primitives/cn";

import { pluralFormStatus } from "@/packages/strings/showing-messages/plural-forms";
import { List } from "@/components/ui/list";
import { Row } from "@/components/ui/layout/row";
import { Box } from "@/components/ui/layout/box";
import { Text } from "@/components/ui/typography";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

import { PLURAL_FORM_FIELD_ATTRIBUTE } from "@/packages/content-editor/translating-plurals/plural-form-field";
import { contentEditorPluralFormsMessages as messages } from "@/packages/content-editor/translating-plurals/plural-forms.messages";
import {
  ContentEditorPluralFormsModeToggle,
  ContentEditorPluralRawOnlyHint,
  formatPluralFormExample,
  formatPluralFormFinding,
} from "./plural-forms-parts";
import { PLURAL_FIELD_OVER_MARKS, PluralFormLimit } from "./plural-form-limit";
import type { ContentEditorPluralFormsState } from "./plural-forms-state";

/*
 * Condensed plural editor for grid rows (Side by side, Grid + context, Review) and the
 * All languages cell. One line per form: the source cell lists the source forms and the
 * target cell the fields. Both wrap long text, and the source cell levels each pair of
 * lines to the taller one, so a form's source and translation always start side by side.
 */

/** Pairs a source form line with its target line, so the two can be levelled. */
const SOURCE_LINE_ATTRIBUTE = "data-plural-source-line";
export const TARGET_LINE_ATTRIBUTE = "data-plural-target-line";

/** The lines of a source or target cell, one per form. */
export function PluralFormLines({
  framed = false,
  className,
  ...props
}: React.ComponentProps<"ol"> & {
  /** Matches the padding of the source card, including the border. */
  framed?: boolean;
}) {
  return (
    <ol
      {...props}
      className={cn(
        framed &&
          "rounded-lg border border-border bg-background px-3 py-1.5 text-(length:--editor-font-size)",
        className,
      )}
    />
  );
}

/** One form's line. Props pass through, so a tooltip can use the line as its trigger. */
export function PluralFormLine({
  side,
  formKey,
  ...props
}: Omit<React.ComponentProps<"li">, "className"> & { side: "source" | "target"; formKey: string }) {
  return (
    <li
      {...props}
      {...{ [side === "source" ? SOURCE_LINE_ATTRIBUTE : TARGET_LINE_ATTRIBUTE]: formKey }}
      className="flex min-h-[calc(var(--editor-line-height)+0.5rem)] min-w-0 items-start gap-2 py-1"
    />
  );
}

/**
 * The form's name, such as `one` or `few`. It keeps its size when a person enlarges the text, also
 * inside a source, where `text-2xs` grows: its column is as wide as the longest name.
 */
export function PluralFormKey(props: Omit<React.ComponentProps<"span">, "className">) {
  return (
    <span
      {...props}
      className="w-10 shrink-0 font-mono text-[0.6875rem] leading-(--editor-line-height) text-muted-foreground"
    />
  );
}

export function PluralFormText({
  subtle = false,
  ...props
}: Omit<React.ComponentProps<"span">, "className"> & { subtle?: boolean }) {
  return (
    <span
      {...props}
      className={cn(
        "min-w-0 flex-1 leading-(--editor-line-height) [overflow-wrap:anywhere]",
        subtle && "text-muted-foreground",
      )}
    />
  );
}

/** A form as a card, for the layouts that stack the forms. The ring shows while its field has focus. */
export function PluralFormCard({
  hasError,
  disabled = false,
  children,
}: {
  hasError: boolean;
  disabled?: boolean;
  children: ReactNode;
}) {
  return (
    <li
      className={cn(
        "min-w-0 space-y-2 rounded-2xl border bg-background p-3 shadow-resting",
        hasError ? "border-destructive-border" : "border-border",
        "focus-within:border-ring focus-within:ring-[3px] focus-within:ring-inset focus-within:ring-ring/50",
        disabled && "bg-muted-faint",
      )}
    >
      {children}
    </li>
  );
}

/** A form's source text in its card, on grey: only the field below it is white. */
export function PluralFormSource({ lang, children }: { lang?: string; children: ReactNode }) {
  return (
    <Box background="mutedOpaque" borderRadius="medium" paddingX="1.5u" paddingY="1u">
      <Text size="small" wrapStyle="pretty" tone="content" breakBehavior="anywhere" lang={lang}>
        {children}
      </Text>
    </Box>
  );
}

/** Keeps its place when the form is fine, so fields do not move as people type. */
export function PluralFormStatusIcon({ status }: { status: "ok" | "warning" | "error" }) {
  return (
    <span className="flex h-(--editor-line-height) w-3.5 shrink-0 items-center" aria-hidden>
      {status === "ok" ? null : (
        <WarningCircleIcon
          className={cn("size-3.5", status === "error" ? "text-destructive" : "text-warning")}
        />
      )}
    </span>
  );
}

/** What the text of a condensed form field looks like. */
export const CONDENSED_FIELD_TEXT_CLASS_NAME =
  "rounded-xs bg-background px-1 text-(length:--editor-font-size) leading-(--editor-line-height) [overflow-wrap:anywhere]";

export function ContentEditorPluralFormsCondensed({
  state,
  maxLength,
  disabled = false,
  framed = false,
  autoFocus = false,
  className,
  footerActions,
  renderRaw,
}: {
  state: ContentEditorPluralFormsState;
  maxLength?: number | null;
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
        <PluralFormLines ref={listRef} framed={framed}>
          {state.forms.map((form) => {
            const value = state.values[form.key] ?? "";
            const status = pluralFormStatus(state.findings[form.key] ?? []);
            return (
              <PluralFormLine key={form.key} side="target" formKey={form.key}>
                <Tooltip>
                  <TooltipTrigger render={<PluralFormKey aria-hidden />}>{form.key}</TooltipTrigger>
                  <TooltipContent>{form.sourceText}</TooltipContent>
                </Tooltip>
                <PluralFormLimit
                  locale={state.locale}
                  value={value}
                  maxLength={maxLength}
                  fieldClassName={CONDENSED_FIELD_TEXT_CLASS_NAME}
                >
                  <textarea
                    {...{ [PLURAL_FORM_FIELD_ATTRIBUTE]: "" }}
                    dir="auto"
                    lang={contentLang(state.locale)}
                    rows={1}
                    value={value}
                    disabled={disabled}
                    aria-label={intl.formatMessage(messages.fieldLabel, { form: form.key })}
                    aria-invalid={status === "error"}
                    aria-describedby={showFindings ? findingsId : undefined}
                    placeholder={formatPluralFormExample(intl, form)}
                    onChange={(event) => state.setFormValue(form.key, event.target.value)}
                    onKeyDown={(event) => {
                      if (switchLetterCaseOnKey(event, { locale: state.locale })) return;
                      insertTagsOnKey(event, { sourceText: form.sourceText, isPluralForm: true });
                    }}
                    className={cn(
                      CONDENSED_FIELD_TEXT_CLASS_NAME,
                      "block field-sizing-content min-h-(--editor-line-height) w-full min-w-0 flex-1 resize-none outline-1 outline-ring/40 placeholder:text-muted-foreground focus:outline-ring disabled:cursor-not-allowed",
                      maxLength && PLURAL_FIELD_OVER_MARKS,
                      status === "error" && "outline-destructive",
                    )}
                  />
                </PluralFormLimit>
                <PluralFormStatusIcon status={status} />
              </PluralFormLine>
            );
          })}
        </PluralFormLines>
      ) : (
        <>
          {renderRaw()}
          <ContentEditorPluralRawOnlyHint state={state} />
        </>
      )}

      {showFindings ? (
        <List id={findingsId} size="xsmall" spacing="0.25u">
          {[...findingLines].map(([label, line]) => (
            <Text
              tagName="li"
              key={label}
              size="inherit"
              breakBehavior="anywhere"
              tone={line.error ? "critical" : "warn"}
            >
              {intl.formatMessage(messages.formFinding, {
                form: intl.formatList(line.forms, { type: "unit" }),
                finding: label,
              })}
            </Text>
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
