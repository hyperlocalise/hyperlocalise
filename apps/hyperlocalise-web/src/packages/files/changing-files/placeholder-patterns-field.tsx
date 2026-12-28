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
"use client";

import { type ReactNode, useId, useMemo, useState } from "react";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Box } from "@/components/ui/layout/box";
import { Text } from "@/components/ui/typography";
import { Textarea } from "@/components/ui/textarea";
import { useMistake } from "@/components/ui/use-form-mistakes";
import {
  extractCustomPlaceholderSpans,
  MAX_PLACEHOLDER_PATTERN_LENGTH,
  MAX_PLACEHOLDER_PATTERNS,
  type PlaceholderPatternError,
  validatePlaceholderPattern,
} from "@/lib/i18n/placeholder-patterns";

import { placeholderPatternsFieldMessages as messages } from "./placeholder-patterns-field.messages";

const PATTERN_ERROR_MESSAGES: Record<PlaceholderPatternError, MessageDescriptor> = {
  empty: messages.patternErrorInvalid,
  too_long: messages.patternErrorTooLong,
  invalid: messages.patternErrorInvalid,
  unsupported_syntax: messages.patternErrorUnsupported,
  matches_empty: messages.patternErrorMatchesEmpty,
};

export interface PlaceholderPatternsDraft {
  /** One pattern per non-blank line, trimmed. */
  patterns: string[];
  errors: { line: number; error: PlaceholderPatternError }[];
  tooMany: boolean;
  invalid: boolean;
}

/** Reads the one-pattern-per-line text of a patterns field and checks each pattern. */
export function readPlaceholderPatternsText(text: string): PlaceholderPatternsDraft {
  const patterns = text
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "");
  const errors = patterns.flatMap((pattern, index) => {
    const error = validatePlaceholderPattern(pattern);
    return error ? [{ line: index + 1, error }] : [];
  });
  const tooMany = patterns.length > MAX_PLACEHOLDER_PATTERNS;
  return { patterns, errors, tooMany, invalid: errors.length > 0 || tooMany };
}

/**
 * A textarea of custom placeholder patterns, one per line, with the errors of each line and a
 * sample field that previews what the patterns match. Read only, it still previews matches.
 */
export function PlaceholderPatternsField({
  label,
  done,
  hint,
  text,
  onTextChange,
  readOnly = false,
  disabled = false,
  showErrors = !readOnly,
  control,
  className,
}: {
  label: ReactNode;
  /** "Saved" beside the label, for a field that saves by itself. */
  done?: ReactNode;
  hint: ReactNode;
  text: string;
  onTextChange?: (text: string) => void;
  readOnly?: boolean;
  disabled?: boolean;
  /** Off while people still type in a field that says what is wrong only once they leave it. */
  showErrors?: boolean;
  /** Takes the place of the textarea, such as a field that saves by itself. */
  control?: (props: { id: string; describedBy: string; placeholder: string }) => ReactNode;
  className?: string;
}) {
  const intl = useIntl();
  const fieldId = useId();
  const sampleFieldId = useId();
  const [sampleText, setSampleText] = useState("");
  const draft = useMemo(() => readPlaceholderPatternsText(text), [text]);
  useMistake(draft.invalid && showErrors);
  const sampleMatches = useMemo(
    () =>
      draft.invalid || !sampleText ? [] : extractCustomPlaceholderSpans(sampleText, draft.patterns),
    [draft, sampleText],
  );

  return (
    <div className={className ?? "flex flex-col gap-2"}>
      <Box display="flex" alignY="center" spacing="1u">
        <Label htmlFor={fieldId}>{label}</Label>
        {done}
      </Box>
      {control ? (
        control({
          id: fieldId,
          describedBy: `${fieldId}-hint`,
          placeholder: intl.formatMessage(messages.patternsPlaceholder),
        })
      ) : (
        <Textarea
          id={fieldId}
          value={text}
          onChange={(event) => onTextChange?.(event.target.value)}
          readOnly={readOnly}
          disabled={disabled}
          placeholder={readOnly ? undefined : intl.formatMessage(messages.patternsPlaceholder)}
          aria-invalid={draft.invalid || undefined}
          aria-describedby={`${fieldId}-hint`}
          font="mono"
          maxHeight="medium"
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          rows={3}
        />
      )}
      <Text id={`${fieldId}-hint`} size="small" tone="subtle">
        {hint}
      </Text>
      {draft.invalid && showErrors ? (
        <Box role="alert">
          <ul className="flex flex-col gap-1 text-sm text-destructive">
            {draft.tooMany ? (
              <Box tagName="li">
                <FormattedMessage
                  {...messages.patternErrorTooMany}
                  values={{ max: MAX_PLACEHOLDER_PATTERNS }}
                />
              </Box>
            ) : null}
            {draft.errors.map(({ line, error }) => (
              <Box tagName="li" key={line}>
                <FormattedMessage
                  {...PATTERN_ERROR_MESSAGES[error]}
                  values={{ line, max: MAX_PLACEHOLDER_PATTERN_LENGTH }}
                />
              </Box>
            ))}
          </ul>
        </Box>
      ) : null}

      {draft.patterns.length > 0 && !draft.invalid ? (
        <>
          <Box paddingTop="1u">
            <Label htmlFor={sampleFieldId}>
              <FormattedMessage {...messages.sampleLabel} />
            </Label>
          </Box>
          <Input
            id={sampleFieldId}
            value={sampleText}
            onChange={(event) => setSampleText(event.target.value)}
            placeholder={intl.formatMessage(messages.samplePlaceholder)}
            disabled={disabled}
            spellCheck={false}
          />
          {sampleText ? (
            <Text size="small" tone="subtle" aria-live="polite">
              {sampleMatches.length > 0 ? (
                <FormattedMessage
                  {...messages.sampleMatches}
                  values={{
                    count: sampleMatches.length,
                    matches: sampleMatches.map((match) => match.literal).join(", "),
                  }}
                />
              ) : (
                <FormattedMessage {...messages.sampleNoMatches} />
              )}
            </Text>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
