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
import type { ReactNode } from "react";
import { observer } from "mobx-react-lite";
import { FormattedMessage } from "react-intl";

import { Badge } from "@/components/ui/badge";
import { useIsPhone } from "@/components/ui/use-is-phone";

import { ContentEditorHiddenStringBadge } from "@/packages/strings/describing-strings/hidden-string-badge";
import { ContentEditorLockedStringBadge } from "@/packages/strings/describing-strings/locked-string-badge";
import { ContentEditorSegmentLockToggle } from "@/packages/content-editor/changing-strings/lock-toggle";
import {
  SegmentStatusBadge,
  shouldShowSegmentStatusBadge,
} from "@/packages/strings/describing-strings/string-status";
import { stringHeaderMessages } from "./string-header.messages";
import type { ContentEditorSegment } from "@/packages/strings/describing-strings/string-types";
import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";

import { StringArrows } from "./string-arrows";

export const ContentEditorEditorHeader = observer(function ContentEditorEditorHeader({
  segment,
  segmentPosition,
  totalSegments,
  isTargetDirty,
  actionsMenu,
  hasPreviousSegment,
  hasNextSegment,
  isMac,
  onPrevious,
  onNext,
  isNavigationBlocked = false,
  canEditTranslations = false,
  onToggleLocked,
}: {
  segment: ContentEditorSegment;
  segmentPosition: number;
  totalSegments: number;
  isTargetDirty: boolean;
  /** The string's "..." menu, which the app fills. */
  actionsMenu?: ReactNode;
  hasPreviousSegment: boolean;
  hasNextSegment: boolean;
  isMac: boolean;
  onPrevious: () => void;
  onNext: () => void;
  isNavigationBlocked?: boolean;
  canEditTranslations?: boolean;
  onToggleLocked?: () => void | Promise<void>;
}) {
  // There they are at the bottom, beside Approve.
  const isPhone = useIsPhone();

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
            {...stringHeaderMessages.segmentPosition}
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
            <FormattedMessage {...stringHeaderMessages.unsavedChanges} />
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
        {actionsMenu}
        {isPhone ? null : (
          <StringArrows
            hasPrevious={hasPreviousSegment}
            hasNext={hasNextSegment}
            isMac={isMac}
            disabled={isNavigationBlocked}
            onPrevious={onPrevious}
            onNext={onNext}
          />
        )}
      </Row>
    </Box>
  );
});
