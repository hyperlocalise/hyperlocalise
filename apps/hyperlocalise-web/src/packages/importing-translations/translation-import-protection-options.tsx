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

import { useId } from "react";
import { FormattedMessage } from "react-intl";

import { Checkbox } from "@/components/ui/checkbox";
import type { TranslationImportProtections } from "./importing-translations.types";
import { cn } from "@/lib/primitives/cn";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";

import { translationImportProtectionOptionsMessages as messages } from "./translation-import-protection-options.messages";

const OVERWRITE_APPROVED_OPTION = {
  key: "overwriteApproved",
  label: messages.overwriteApproved,
  help: messages.overwriteApprovedHelp,
} as const;

const ALLOW_EQUAL_TO_SOURCE_OPTION = {
  key: "allowEqualToSource",
  label: messages.allowEqualToSource,
  help: messages.allowEqualToSourceHelp,
} as const;

/**
 * Lets a person turn off an import's protections: approved translations and source-equal rows.
 * Only people who can approve may replace approved translations, so the others do not see it.
 */
export function TranslationImportProtectionOptions({
  value,
  onChange,
  disabled = false,
  canApprove = true,
  className,
}: {
  value: TranslationImportProtections;
  onChange: (value: TranslationImportProtections) => void;
  disabled?: boolean;
  canApprove?: boolean;
  className?: string;
}) {
  const id = useId();
  const options = canApprove
    ? [OVERWRITE_APPROVED_OPTION, ALLOW_EQUAL_TO_SOURCE_OPTION]
    : [ALLOW_EQUAL_TO_SOURCE_OPTION];

  return (
    <div className={cn("space-y-2", className)}>
      {options.map((option) => {
        const inputId = `${id}-${option.key}`;
        return (
          <Row key={option.key} spacing="1u" alignY="start" width="auto">
            <Checkbox
              id={inputId}
              align="text"
              checked={value[option.key]}
              disabled={disabled}
              onCheckedChange={(checked) => onChange({ ...value, [option.key]: checked === true })}
            />
            <Box minWidth="0">
              <label htmlFor={inputId} className="text-sm font-medium">
                <FormattedMessage {...option.label} />
              </label>
              <Text size="xsmall" tone="subtle">
                <FormattedMessage {...option.help} />
              </Text>
            </Box>
          </Row>
        );
      })}
    </div>
  );
}

/** Shown instead of the approval control to people who cannot approve on import. */
/** What an import may replace: approved translations only for someone who may approve them. */
export function allowedTranslationImportProtections(
  protections: TranslationImportProtections,
  canApprove: boolean,
): TranslationImportProtections {
  return canApprove ? protections : { ...protections, overwriteApproved: false };
}

/** Tells people who can't approve that their rows go to review. */
export function TranslationImportReviewOnlyNote({ className }: { className?: string }) {
  return (
    <p className={cn("text-xs text-muted-foreground", className)}>
      <FormattedMessage {...messages.reviewOnly} />
    </p>
  );
}
