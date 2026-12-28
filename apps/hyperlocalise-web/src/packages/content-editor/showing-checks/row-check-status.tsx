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
import { useMemo } from "react";
import { useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Rows } from "@/components/ui/layout/rows";
import { Spinner } from "@/components/ui/spinner";
import { Text } from "@/components/ui/typography";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

import { ContentEditorFormatCheckStatusIcon } from "./format-check-status-icon";
import { CharactersLeft } from "@/packages/strings/describing-strings/character-meter";
import { formatOverLimit, isLengthCheck } from "@/packages/strings/describing-strings/length-limit";
import { formatCheckTone } from "@/packages/strings/describing-strings/format-check-tone";
import { rowChecksMessages } from "./row-checks.messages";
import type { ContentEditorFormatCheck } from "@/packages/strings/describing-strings/string-types";

import {
  actionableFormatChecks,
  errorsFirst,
  presentQaIssue,
  worstActionableFormatCheckStatus,
} from "./check-fixes";

const FORMAT_CHECK_TEXT_TONES = {
  safe: "positive",
  watch: "warn",
  risk: "critical",
  info: "info",
} as const;

/** "Format & QA failed: 2 issues", or "No QA issues". */
export function useQaStatusLabel(issues: ContentEditorFormatCheck[]) {
  const intl = useIntl();
  const status = worstActionableFormatCheckStatus(issues);
  if (!status) return intl.formatMessage(rowChecksMessages.qaStatusClear);
  return intl.formatMessage(
    status === "fail" ? rowChecksMessages.formatCheckFail : rowChecksMessages.formatCheckWarn,
    { count: issues.length },
  );
}

export function ContentEditorSideBySideQaStatus({
  formatChecks,
  overLimit,
  isLoading = false,
  onActivate,
}: {
  formatChecks: ContentEditorFormatCheck[];
  /** The length of a translation that is over its limit. It shows at once, before QA runs. */
  overLimit?: { count: number; maxLength: number };
  isLoading?: boolean;
  onActivate?: () => void;
}) {
  const intl = useIntl();
  const issues = useMemo(
    () =>
      errorsFirst(actionableFormatChecks(formatChecks)).filter(
        (check) => !overLimit || !isLengthCheck(check),
      ),
    [formatChecks, overLimit],
  );
  const status = worstActionableFormatCheckStatus(issues);
  const issuesLabel = useQaStatusLabel(issues);
  const limitLabel = overLimit
    ? formatOverLimit(intl, overLimit.count - overLimit.maxLength, overLimit.maxLength)
    : null;

  if (isLoading && !overLimit) {
    return (
      <span
        className="inline-flex size-6 items-center justify-center"
        role="status"
        aria-label={intl.formatMessage(rowChecksMessages.formatCheckLoading)}
      >
        <Spinner size="sm" />
      </span>
    );
  }

  if (formatChecks.length === 0 && !overLimit) {
    return null;
  }

  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            size={status || overLimit ? "xs" : "icon-xs"}

            // With a limit, the words in the button are its name.
            aria-label={limitLabel ? undefined : issuesLabel}
            data-status={overLimit ? "fail" : (status ?? "pass")}
            onClick={onActivate}
          />
        }
      >
        <Box display="inline-flex" alignItems="center" gap="0.5u">
          {overLimit ? (
            <>
              <CharactersLeft {...overLimit} />
              <VisuallyHidden>
                {limitLabel} {status ? issuesLabel : null}
              </VisuallyHidden>
            </>
          ) : null}
          {overLimit && !status ? null : (
            <ContentEditorFormatCheckStatusIcon status={status ?? "pass"} className="size-3.5" />
          )}
          {status ? (
            <Text
              tone={FORMAT_CHECK_TEXT_TONES[formatCheckTone(status)]}
              size="xsmall"
              weight="medium"
              tagName="span"
            >
              {issues.length}
            </Text>
          ) : null}
        </Box>
      </TooltipTrigger>
      <TooltipContent>
        {issues.length > 0 || limitLabel ? (
          <Rows spacing="0.5u">
            {limitLabel ? (
              <Text tagName="span" size="inherit" tone="inherit">
                {limitLabel}
              </Text>
            ) : null}
            {issues.map((check) => (
              <Text key={check.id} tagName="span" size="inherit" tone="inherit">
                {presentQaIssue(check).message}
              </Text>
            ))}
          </Rows>
        ) : (
          issuesLabel
        )}
      </TooltipContent>
    </Tooltip>
  );
}
