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
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Spinner } from "@/components/ui/spinner";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Text } from "@/components/ui/typography";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { cn } from "@/lib/primitives/cn";

import { ContentEditorFormatCheckStatusIcon } from "./format-check-status-icon";
import { useGuidelineLimit } from "./guideline-limit-context";
import { contentEditorGuidelineCheckMessages } from "./guideline-checks.messages";
import { guidelineCheckNeedsExplain } from "./guideline-check-rules";
import { rowChecksMessages } from "./row-checks.messages";
import type { ContentEditorFormatCheck } from "@/packages/strings/describing-strings/string-types";

import {
  actionableFormatChecks,
  applyQaSuggestion,
  errorsFirst,
  presentQaIssue,
  qaProblemTokenMatches,
  replacesQaTermAsWholeWord,
} from "./check-fixes";
import { useQaStatusLabel } from "./row-check-status";

export function ContentEditorSideBySideInlineQa({
  formatChecks,
  isLoading = false,
  targetText,
  onFix,
  explainingCheckId = null,
  onExplain,
}: {
  formatChecks: ContentEditorFormatCheck[];
  isLoading?: boolean;
  targetText: string;
  onFix?: (nextText: string) => void;
  explainingCheckId?: string | null;
  onExplain?: (check: ContentEditorFormatCheck) => void;
}) {
  const issues = errorsFirst(actionableFormatChecks(formatChecks));
  if (issues.length === 0) {
    return null;
  }

  const lines = (
    <Rows spacing="0.5u">
      {issues.map((check) => (
        <InlineQaIssue
          key={check.id}
          check={check}
          targetText={targetText}
          onFix={onFix}
          explainingCheckId={explainingCheckId}
          onExplain={onExplain}
        />
      ))}
    </Rows>
  );

  if (isLoading) {
    // Re-checking keeps the box exactly as tall as the issues it replaces, so the rows
    // below do not move on every check. The stale issues and their Fix are hidden.
    return (
      <Box data-testid="content-editor-inline-qa" position="relative" paddingY="0.5u">
        <div className="invisible" aria-hidden inert>
          {lines}
        </div>
        <ContentEditorSideBySideQaChecking className="absolute inset-0" />
      </Box>
    );
  }

  return (
    <Box data-testid="content-editor-inline-qa" paddingY="0.5u">
      {lines}
    </Box>
  );
}

function InlineQaIssue({
  check,
  targetText,
  onFix,
  explainingCheckId,
  onExplain,
}: {
  check: ContentEditorFormatCheck;
  targetText: string;
  onFix?: (nextText: string) => void;
  explainingCheckId: string | null;
  onExplain?: (check: ContentEditorFormatCheck) => void;
}) {
  const guidelineLimit = useGuidelineLimit(check);
  const presented = presentQaIssue(check);
  const wholeTerm = replacesQaTermAsWholeWord(check);
  const canFix = Boolean(
    presented.problemToken &&
    presented.suggestion &&
    qaProblemTokenMatches(targetText, presented.problemToken, wholeTerm) &&
    onFix,
  );
  const canExplain = Boolean(onExplain && guidelineCheckNeedsExplain(check));

  const actions =
    canFix || canExplain ? (
      <Row spacing="0.5u" alignY="center">
        {canExplain ? (
          <Button
            type="button"
            variant="outline"
            size="xs"
            disabled={explainingCheckId === check.id}
            onClick={() => onExplain?.(check)}
          >
            {explainingCheckId === check.id ? (
              <FormattedMessage {...contentEditorGuidelineCheckMessages.explaining} />
            ) : (
              <FormattedMessage {...contentEditorGuidelineCheckMessages.explain} />
            )}
          </Button>
        ) : null}
        {canFix ? (
          <Button
            type="button"
            variant="outline"
            size="xs"
            onClick={() => {
              onFix?.(
                applyQaSuggestion(targetText, presented.problemToken!, presented.suggestion!, {
                  wholeTerm,
                }),
              );
            }}
          >
            <FormattedMessage {...rowChecksMessages.qaIssueFix} />
          </Button>
        ) : null}
      </Row>
    ) : null;

  if (guidelineLimit) {
    return (
      <Text tagName="div" size="xsmall" tone="content">
        {guidelineLimit}
      </Text>
    );
  }

  const text = (
    <>
      <VisuallyHidden>{presented.label}</VisuallyHidden> {presented.message}
      {presented.suggestion ? (
        <>
          {" · "}
          <FormattedMessage
            {...rowChecksMessages.qaIssueSuggested}
            values={{ suggestion: presented.suggestion }}
          />
        </>
      ) : null}
    </>
  );
  return (
    <Box
      background={presented.status === "fail" ? "critical" : "warn"}
      borderRadius="standard"
      paddingX="1u"
      paddingY="0.5u"
    >
      <Row spacing="1u" alignY="start" width="auto">
        <ContentEditorFormatCheckStatusIcon
          status={presented.status}
          className="mt-0.5 size-3.5 shrink-0"
        />
        <Box minWidth="0" flexSize="grow">
          <Tooltip whenTruncated>
            <TooltipTrigger
              render={
                <Text
                  size="xsmall"
                  wrapStyle="pretty"
                  lineClamp={2}
                  breakBehavior="anywhere"
                  tone="content"
                />
              }
            >
              {text}
            </TooltipTrigger>
            <TooltipContent>{text}</TooltipContent>
          </Tooltip>
        </Box>
        {actions ? <div className="-my-0.5 shrink-0">{actions}</div> : null}
      </Row>
    </Box>
  );
}

/**
 * What the checks found, on rows that are not open. It sits level with the key line of the source
 * card, so one issue does not make the row taller. No tint: many rows show one at the same time.
 */
export function ContentEditorSideBySideQaLines({
  formatChecks,
  onActivate,
}: {
  formatChecks: ContentEditorFormatCheck[];
  onActivate: () => void;
}) {
  const issues = errorsFirst(actionableFormatChecks(formatChecks));
  const statusLabel = useQaStatusLabel(issues);
  if (issues.length === 0) return null;

  return (
    <button
      type="button"
      data-slot="qa-lines"
      className="flex w-full flex-col gap-1 rounded-md px-3 py-1 text-start hover:bg-accent-muted focus-visible:outline-2 focus-visible:outline-ring"
      onClick={onActivate}
    >
      <VisuallyHidden>{statusLabel}</VisuallyHidden>
      {issues.map((check) => {
        const { label, message } = presentQaIssue(check);
        return (
          <Row tagName="span" key={check.id} spacing="1u" alignY="start">
            <ContentEditorFormatCheckStatusIcon status={check.status} className="mt-px size-3.5" />
            <Text tagName="span" size="xsmall" wrapStyle="pretty" lineClamp={2} tone="content">
              <VisuallyHidden>{label}</VisuallyHidden> {message}
            </Text>
          </Row>
        );
      })}
    </button>
  );
}

/** "Checking format & QA" status. Positioned by the caller so it never adds a line. */
export function ContentEditorSideBySideQaChecking({ className }: { className?: string }) {
  const intl = useIntl();
  return (
    <div
      role="status"
      aria-label={intl.formatMessage(rowChecksMessages.formatCheckLoading)}
      className={cn("flex items-center gap-1", className)}
    >
      <Spinner size="sm" />
      <Text size="xsmall" tone="subtle">
        {/* oxlint-disable-next-line hyperlocalise/no-loading-words -- It names a check that runs, "Checking format & QA". */}
        <FormattedMessage {...rowChecksMessages.formatCheckLoading} />
      </Text>
    </div>
  );
}
