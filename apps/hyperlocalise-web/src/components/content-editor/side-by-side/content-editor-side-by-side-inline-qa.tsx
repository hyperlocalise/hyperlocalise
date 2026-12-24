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
import { Spinner } from "@/components/ui/spinner";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Text } from "@/components/ui/typography";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { cn } from "@/lib/primitives/cn";

import { ContentEditorFormatCheckStatusIcon } from "@/components/content-editor/editor/content-editor-format-check-status-icon";
import { contentEditorGuidelineCheckMessages } from "@/components/content-editor/project-file/content-editor-guideline-checks.messages";
import { guidelineCheckNeedsExplain } from "@/components/content-editor/project-file/content-editor-guideline-checks";
import { contentEditorSideBySidePanelMessages } from "@/components/content-editor/shared/content-editor.messages";
import type { ContentEditorFormatCheck } from "@/components/content-editor/shared/types";
import { useOptionalCatWorkspace } from "@/components/content-editor/workspace/content-editor-workspace-context";

import {
  actionableFormatChecks,
  applyQaSuggestion,
  presentQaIssue,
  qaProblemTokenMatches,
  replacesQaTermAsWholeWord,
} from "./content-editor-side-by-side-qa";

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
  const workspace = useOptionalCatWorkspace();
  const issues = actionableFormatChecks(formatChecks);
  // An error is shown before a warning, whichever check ran first.
  const firstIssue = issues.find((check) => check.status === "fail") ?? issues[0];

  if (!firstIssue) {
    return null;
  }

  const presented = presentQaIssue(firstIssue);
  const moreCount = issues.length - 1;
  const wholeTerm = replacesQaTermAsWholeWord(firstIssue);
  const canFix = Boolean(
    presented.problemToken &&
    presented.suggestion &&
    qaProblemTokenMatches(targetText, presented.problemToken, wholeTerm) &&
    onFix,
  );
  const canExplain = Boolean(onExplain && guidelineCheckNeedsExplain(firstIssue));

  const actions =
    canFix || canExplain || (moreCount > 0 && workspace) ? (
      <Row spacing="0.5u" alignY="center">
        {canExplain ? (
          <Button
            type="button"
            variant="outline"
            size="xs"
            disabled={explainingCheckId === firstIssue.id}
            onClick={() => onExplain?.(firstIssue)}
          >
            {explainingCheckId === firstIssue.id ? (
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
            <FormattedMessage {...contentEditorSideBySidePanelMessages.qaIssueFix} />
          </Button>
        ) : null}
        {moreCount > 0 && workspace ? (
          <Button
            type="button"
            variant="outline"
            size="xs"
            onClick={() => workspace.ui.revealQaDetails()}
          >
            <FormattedMessage
              {...contentEditorSideBySidePanelMessages.qaIssueMore}
              values={{ count: moreCount }}
            />
          </Button>
        ) : null}
      </Row>
    ) : null;

  const text = (
    <>
      <VisuallyHidden>{presented.label}</VisuallyHidden> {presented.message}
      {presented.suggestion ? (
        <>
          {" · "}
          <FormattedMessage
            {...contentEditorSideBySidePanelMessages.qaIssueSuggested}
            values={{ suggestion: presented.suggestion }}
          />
        </>
      ) : null}
    </>
  );
  const issue = (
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

  if (isLoading) {
    // Re-checking keeps the box exactly as tall as the issue it replaces, so the rows
    // below do not move on every check. The stale issue and its Fix are hidden.
    return (
      <Box data-testid="content-editor-inline-qa" position="relative" paddingY="0.5u">
        <div className="invisible" aria-hidden inert>
          {issue}
        </div>
        <ContentEditorSideBySideQaChecking className="absolute inset-0" />
      </Box>
    );
  }

  return (
    <Box data-testid="content-editor-inline-qa" paddingY="0.5u">
      {issue}
    </Box>
  );
}

/** "Checking format & QA" status. Positioned by the caller so it never adds a line. */
export function ContentEditorSideBySideQaChecking({ className }: { className?: string }) {
  const intl = useIntl();
  return (
    <div
      role="status"
      aria-label={intl.formatMessage(contentEditorSideBySidePanelMessages.formatCheckLoading)}
      className={cn("flex items-center gap-1", className)}
    >
      <Spinner size="xs" />
      <Text size="xsmall" tone="subtle">
        <FormattedMessage {...contentEditorSideBySidePanelMessages.formatCheckLoading} />
      </Text>
    </div>
  );
}
