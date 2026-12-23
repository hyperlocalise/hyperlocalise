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
import type { ReactNode } from "react";
import { useIntl } from "react-intl";

import { cn } from "@/lib/primitives/cn";
import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";

import { contentEditorPluralFormsMessages as messages } from "./content-editor-plural-forms.messages";
import { ContentEditorPluralFormsCondensed } from "./content-editor-plural-forms-condensed";
import {
  ContentEditorPluralFormsModeToggle,
  ContentEditorPluralRawOnlyHint,
} from "./content-editor-plural-forms-parts";
import { ContentEditorPluralFormsStacked } from "./content-editor-plural-forms-stacked";
import { useContentEditorPluralForms } from "./content-editor-plural-forms-state";

/**
 * Shows a plural target one form at a time when the source is a lone ICU plural, and the
 * raw editor (`renderRaw`) otherwise or when the translator picks the ICU view.
 * Key it by segment, so a new string starts with fresh fields.
 */
export function ContentEditorPluralFormsGate({
  layout,
  sourceText,
  messageFormat,
  value,
  locale,
  disabled = false,
  framed = false,
  autoFocus = false,
  className,
  footerActions,
  onChange,
  renderRaw,
}: {
  layout: "stacked" | "condensed";
  /** Condensed only: draw the fields in a box like the Comfortable source card. */
  framed?: boolean;
  /** Condensed only: focus the first empty form (or the first form) on mount. */
  autoFocus?: boolean;
  className?: string;
  /** Condensed only: row actions shown after the Forms/ICU switch, so form lines use the full width. */
  footerActions?: ReactNode;
  sourceText: string;
  messageFormat?: string | null;
  value: string;
  locale: string;
  disabled?: boolean;
  onChange: (value: string) => void;
  renderRaw: () => ReactNode;
}) {
  const intl = useIntl();
  const state = useContentEditorPluralForms({ sourceText, messageFormat, value, locale, onChange });
  if (!state) {
    return renderRaw();
  }

  if (layout === "condensed") {
    return (
      <ContentEditorPluralFormsCondensed
        state={state}
        disabled={disabled}
        framed={framed}
        autoFocus={autoFocus}
        className={className}
        footerActions={footerActions}
        renderRaw={renderRaw}
      />
    );
  }

  return (
    <div className={cn("space-y-3", className)}>
      <Row spacing="1u" alignX="spaceBetween" alignY="center" width="auto">
        <Text size="xsmall" tone="subtle" numeric="tabular">
          {intl.formatMessage(messages.formsFilled, {
            filled: state.filledCount,
            total: state.forms.length,
          })}
        </Text>
        <ContentEditorPluralFormsModeToggle state={state} disabled={disabled} />
      </Row>
      {state.mode === "forms" ? (
        <ContentEditorPluralFormsStacked state={state} disabled={disabled} />
      ) : (
        <>
          {renderRaw()}
          <ContentEditorPluralRawOnlyHint state={state} />
        </>
      )}
    </div>
  );
}
