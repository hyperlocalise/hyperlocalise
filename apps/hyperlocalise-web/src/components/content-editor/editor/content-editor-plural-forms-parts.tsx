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
import { useIntl, type IntlShape } from "react-intl";

import { cn } from "@/lib/primitives/cn";

import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";
import { SegmentedControl, SegmentedControlItem } from "@/components/ui/segmented-control";
import {
  pluralFormTokens,
  type PluralForm,
  type PluralFormFinding,
} from "@/components/content-editor/message-format/content-editor-plural-forms";

import { contentEditorPluralFormsMessages as messages } from "./content-editor-plural-forms.messages";
import type { ContentEditorPluralFormsState } from "./content-editor-plural-forms-state";

/** "Exactly 0" for an exact match, "2, 3, 4, …" for a category, "1.5" for decimals only. */
export function formatPluralFormExample(intl: IntlShape, form: PluralForm) {
  if (form.isExact) {
    return intl.formatMessage(messages.exactMatch, { number: form.example });
  }
  if (!form.example || form.example.includes(".")) {
    return form.example;
  }
  return intl.formatMessage(messages.usedFor, { numbers: form.example });
}

export function formatPluralFormFinding(intl: IntlShape, finding: PluralFormFinding) {
  switch (finding.kind) {
    case "empty":
      return intl.formatMessage(messages.findingEmpty);
    case "missing-token":
      return intl.formatMessage(messages.findingMissingToken, { token: finding.token });
    case "syntax":
      return intl.formatMessage(messages.findingSyntax);
    case "missing-pound":
      return intl.formatMessage(messages.findingMissingPound);
  }
}

/** Forms / ICU switch. Forms is unavailable while the raw text can't be split into fields. */
export function ContentEditorPluralFormsModeToggle({
  state,
  disabled = false,
}: {
  state: ContentEditorPluralFormsState;
  disabled?: boolean;
}) {
  const intl = useIntl();
  return (
    <SegmentedControl
      aria-label={intl.formatMessage(messages.viewLabel)}
      size="xs"
      value={state.mode}
      disabled={disabled}
      onValueChange={(mode) => state.setMode(mode)}
    >
      {(["forms", "raw"] as const).map((mode) => (
        <SegmentedControlItem
          key={mode}
          value={mode}
          disabled={mode === "forms" && !state.canShowForms}
        >
          {intl.formatMessage(mode === "forms" ? messages.formsView : messages.rawView)}
        </SegmentedControlItem>
      ))}
    </SegmentedControl>
  );
}

export function ContentEditorPluralRawOnlyHint({
  state,
}: {
  state: ContentEditorPluralFormsState;
}) {
  const intl = useIntl();
  if (state.mode !== "raw" || state.canShowForms) {
    return null;
  }
  return (
    <Text size="xsmall" tone="subtle">
      {intl.formatMessage(messages.rawOnlyHint, { arg: state.source.arg })}
    </Text>
  );
}

export function ContentEditorPluralFormFindings({
  id,
  findings,
}: {
  id?: string;
  findings: readonly PluralFormFinding[];
}) {
  const intl = useIntl();
  if (findings.length === 0) {
    return null;
  }
  return (
    <Row
      tagName="ul"
      id={id}
      spacing="1.5u"
      spacingY="0.5u"
      wrap="wrap"
      constrainChildren={false}
      width="auto"
    >
      {findings.map((finding) => (
        <Row
          tagName="li"
          key={finding.kind === "missing-token" ? `${finding.kind}-${finding.token}` : finding.kind}
          spacing="0.5u"
          alignY="center"
          width="auto"
          textSize="xsmall"
          textTone={finding.severity === "error" ? "critical" : "warn"}
        >
          <WarningCircleIcon className="size-3.5 shrink-0" aria-hidden />
          {formatPluralFormFinding(intl, finding)}
        </Row>
      ))}
    </Row>
  );
}

/** Placeholder and tag chips from the form's source; a click inserts at the cursor. */
export function ContentEditorPluralFormTokens({
  sourceText,
  tokens = pluralFormTokens(sourceText),
  value,
  disabled,
  onInsert,
}: {
  sourceText: string;
  /** The chips to offer; the ICU tokens of `sourceText` unless given. */
  tokens?: readonly string[];
  value: string;
  disabled?: boolean;
  onInsert: (token: string) => void;
}) {
  if (tokens.length === 0) {
    return null;
  }
  return (
    <Row spacing="0.5u" wrap="wrap" constrainChildren={false} width="auto" minWidth="0">
      {tokens.map((token) => (
        <button
          key={token}
          type="button"
          disabled={disabled}
          // Keep focus (and the cursor) in the field while inserting.
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => onInsert(token)}
          className={cn(
            "max-w-full rounded-full border px-2 py-0.5 font-mono [overflow-wrap:anywhere] text-2xs [transition:color_var(--duration-enter)_ease,background-color_var(--duration-enter)_ease,border-color_var(--duration-enter)_ease,transform_var(--duration-enter)_var(--ease-out-quint)] active:translate-y-px disabled:opacity-50 motion-reduce:active:translate-y-0",
            value.includes(token)
              ? "border-border text-muted-foreground"
              : "border-category-1-border bg-category-1-muted text-category-1",
          )}
        >
          {token}
        </button>
      ))}
    </Row>
  );
}

export function insertPluralFormToken(
  element: HTMLTextAreaElement | HTMLInputElement | null,
  current: string,
  token: string,
  onChange: (value: string) => void,
) {
  const start = element?.selectionStart ?? current.length;
  const end = element?.selectionEnd ?? current.length;
  onChange(current.slice(0, start) + token + current.slice(end));
  requestAnimationFrame(() => {
    element?.focus();
    element?.setSelectionRange(start + token.length, start + token.length);
  });
}
