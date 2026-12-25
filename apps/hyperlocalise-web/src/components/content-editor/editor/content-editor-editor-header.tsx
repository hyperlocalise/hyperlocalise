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
import { Box } from "@/components/ui/layout/box";
import { ContentEditorOutsideTaskBadge } from "@/packages/strings/describing-strings/outside-task-badge";
import { ContentEditorSourceReviewBadge } from "@/packages/strings/describing-strings/source-review";
import { ArrowLeftIcon, ArrowRightIcon } from "@phosphor-icons/react";
import { observer } from "mobx-react-lite";
import { FormattedMessage, useIntl } from "react-intl";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

import { ContentEditorHiddenStringBadge } from "@/packages/strings/describing-strings/hidden-string-badge";
import { ContentEditorLockedStringBadge } from "@/packages/strings/describing-strings/locked-string-badge";
import { ContentEditorWorkspaceSegmentActionsMenu } from "@/components/content-editor/segment/content-editor-workspace-segment-actions-menu";
import { ContentEditorSegmentLockToggle } from "@/packages/content-editor/changing-strings/lock-toggle";
import {
  SegmentStatusBadge,
  shouldShowSegmentStatusBadge,
} from "@/packages/strings/describing-strings/string-status";
import { contentEditorEditorPanelMessages } from "@/components/content-editor/shared/content-editor.messages";
import type { ContentEditorSegment } from "@/packages/strings/describing-strings/string-types";
import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

import { getCatShortcutLabel } from "@/packages/content-editor/using-shortcuts/keyboard-shortcuts";
import { ContentEditorShortcutHint } from "@/packages/content-editor/using-shortcuts/shortcut-hints";

export const ContentEditorEditorHeader = observer(function ContentEditorEditorHeader({
  segment,
  segmentPosition,
  totalSegments,
  isTargetDirty,
  segmentShareUrl,
  hasPreviousSegment,
  hasNextSegment,
  isMac,
  onPrevious,
  onNext,
  isNavigationBlocked = false,
  canEditTranslations = false,
  onToggleLocked,
  onAddToIssueSheet,
}: {
  segment: ContentEditorSegment;
  segmentPosition: number;
  totalSegments: number;
  isTargetDirty: boolean;
  segmentShareUrl: string | null;
  hasPreviousSegment: boolean;
  hasNextSegment: boolean;
  isMac: boolean;
  onPrevious: () => void;
  onNext: () => void;
  isNavigationBlocked?: boolean;
  canEditTranslations?: boolean;
  onToggleLocked?: () => void | Promise<void>;
  onAddToIssueSheet?: () => void;
}) {
  const intl = useIntl();

  return (
    <Box
      display="flex"
      flexSize="fixed"
      flexWrap="wrap"
      alignX="spaceBetween"
      alignY="center"
      spacing="1.5u"
      border="bottom"
      paddingX={{ base: "2u", large: "2u" }}
      paddingY="1.5u"
    >
      <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false} width="auto">
        <Text tagName="span" font="mono" size="xsmall" tone="subtle" numeric="tabular">
          <FormattedMessage
            {...contentEditorEditorPanelMessages.segmentPosition}
            values={{
              position: String(segmentPosition).padStart(2, "0"),
              total: String(totalSegments).padStart(2, "0"),
            }}
          />
        </Text>
        {shouldShowSegmentStatusBadge(segment.status, segment.isHidden) ? (
          <SegmentStatusBadge status={segment.status} />
        ) : null}
        {segment.isHidden ? <ContentEditorHiddenStringBadge /> : null}
        {segment.isLocked ? <ContentEditorLockedStringBadge /> : null}
        {segment.outsideTask && !segment.isLocked ? <ContentEditorOutsideTaskBadge /> : null}
        {segment.sourceReviewPending ? <ContentEditorSourceReviewBadge /> : null}
        {isTargetDirty ? (
          <Badge variant="unsaved">
            <FormattedMessage {...contentEditorEditorPanelMessages.unsavedChanges} />
          </Badge>
        ) : null}
      </Row>
      <Row spacing="0.5u" alignY="center" width="auto">
        {canEditTranslations && onToggleLocked ? (
          <ContentEditorSegmentLockToggle
            segmentId={segment.id}
            isLocked={Boolean(segment.isLocked)}
            onToggle={onToggleLocked}
            disabled={isNavigationBlocked}
          />
        ) : null}
        <ContentEditorWorkspaceSegmentActionsMenu
          segment={segment}
          segmentShareUrl={segmentShareUrl}
          onAddToIssueSheet={onAddToIssueSheet}
          isAddToIssueSheetDisabled={isNavigationBlocked}
          activity={{
            segmentId: segment.id,
            sourcePath: segment.sourcePath,
            targetLocale: segment.targetLocale,
            label: segment.key,
          }}
        />
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                variant="ghost"
                size="icon-sm"

                onClick={onPrevious}
                disabled={isNavigationBlocked || !hasPreviousSegment}
                aria-label={intl.formatMessage(
                  contentEditorEditorPanelMessages.previousSegmentAria,
                )}
              />
            }
          >
            <ArrowLeftIcon className="size-4 rtl:rotate-180" />
            <ContentEditorShortcutHint shortcut="previous" placement="below" />
          </TooltipTrigger>
          <TooltipContent>
            {intl.formatMessage(contentEditorEditorPanelMessages.previousSegmentTitle, {
              shortcut: getCatShortcutLabel(isMac, "previous"),
            })}
          </TooltipContent>
        </Tooltip>
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                variant="ghost"
                size="icon-sm"

                onClick={onNext}
                disabled={isNavigationBlocked || !hasNextSegment}
                aria-label={intl.formatMessage(contentEditorEditorPanelMessages.nextSegmentAria)}
              />
            }
          >
            <ArrowRightIcon className="size-4 rtl:rotate-180" />
            <ContentEditorShortcutHint shortcut="next" placement="below" />
          </TooltipTrigger>
          <TooltipContent>
            {intl.formatMessage(contentEditorEditorPanelMessages.nextSegmentTitle, {
              shortcut: getCatShortcutLabel(isMac, "next"),
            })}
          </TooltipContent>
        </Tooltip>
      </Row>
    </Box>
  );
});
