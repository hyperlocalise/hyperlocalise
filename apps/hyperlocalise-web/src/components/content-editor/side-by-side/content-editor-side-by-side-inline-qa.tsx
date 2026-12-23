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
import { Text } from "@/components/ui/typography";
import { cn } from "@/lib/primitives/cn";

import { ContentEditorFormatCheckStatusIcon } from "@/components/content-editor/editor/content-editor-format-check-status-icon";
import {
  formatCheckRowBackgroundClass,
  formatCheckStatusClass,
} from "@/components/content-editor/segment/content-editor-tone";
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
  const firstIssue = issues[0];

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
            variant="ghost"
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
            variant="ghost"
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
            variant="ghost"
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

  const issue = (
    <Row spacing="1u" alignY="start" width="auto">
      <ContentEditorFormatCheckStatusIcon
        status={presented.status}
        className="mt-0.5 size-3.5 shrink-0"
      />
      <Box minWidth="0" flexSize="grow" display="flex" flexDirection="column" spacing="0.25u">
        <Text
          size="xsmall"
          weight="medium"
          lineClamp={1}
          className={formatCheckStatusClass(presented.status)}
        >
          {presented.label}
        </Text>
        <Text size="xsmall" wrapStyle="pretty" lineClamp={2}>
          {presented.message}
          {presented.suggestion ? (
            <>
              {" · "}
              <FormattedMessage
                {...contentEditorSideBySidePanelMessages.qaIssueSuggested}
                values={{ suggestion: presented.suggestion }}
              />
            </>
          ) : null}
        </Text>
      </Box>
      {actions ? <div className="-my-0.5 shrink-0">{actions}</div> : null}
    </Row>
  );

  if (isLoading) {
    // Re-checking keeps the box exactly as tall as the issue it replaces, so the rows
    // below do not move on every check. The stale issue and its Fix are hidden.
    return (
      <Box
        data-testid="content-editor-inline-qa"
        position="relative"
        borderRadius="standard"
        background="faint"
        paddingX="1.25u"
        paddingY="1u"
      >
        <div className="invisible" aria-hidden inert>
          {issue}
        </div>
        <ContentEditorSideBySideQaChecking className="absolute inset-0 px-2.5" />
      </Box>
    );
  }

  return (
    <div
      data-testid="content-editor-inline-qa"
      className={cn("rounded-md px-2.5 py-2", formatCheckRowBackgroundClass(presented.status))}
    >
      {issue}
    </div>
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
      <Spinner className="size-3" />
      <Text size="xsmall" tone="subtle">
        <FormattedMessage {...contentEditorSideBySidePanelMessages.formatCheckLoading} />
      </Text>
    </div>
  );
}
