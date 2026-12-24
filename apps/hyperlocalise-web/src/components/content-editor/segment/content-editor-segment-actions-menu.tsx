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
import {
  ClockCounterClockwiseIcon,
  LinkIcon,
  ChatTextIcon,
  DotsThreeIcon,
  ScissorsIcon,
  ArrowsInLineVerticalIcon,
  ArrowUUpLeftIcon,
} from "@phosphor-icons/react";
import type { ReactNode } from "react";
import { observer } from "mobx-react-lite";
import { FormattedMessage, useIntl } from "react-intl";

import {
  useSegmentActivityOpener,
  type SegmentActivitySelection,
} from "@/components/content-editor/activity-log/content-editor-segment-activity";
import { contentEditorSegmentActionsMessages as messages } from "@/components/content-editor/shared/content-editor-chrome.messages";
import { contentEditorEditorPanelMessages } from "@/components/content-editor/shared/content-editor.messages";
import { Button } from "@/components/ui/button";
import { useCopy } from "@/components/ui/use-copy";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/primitives/cn";
import type { ContentEditorSegment } from "@/components/content-editor/shared/types";
import { ContentEditorTranslationVersionsMenuItems } from "@/components/content-editor/versions/content-editor-translation-versions-actions";
import { useContentEditorTranslationVersions } from "@/components/content-editor/versions/content-editor-translation-versions-context";

import {
  useContentEditorSegmentEditing,
  useContentEditorSegmentEditSelection,
} from "./content-editor-segment-edits";
import { useContentEditorSegmentSendBack } from "./content-editor-segment-send-back";
import { contentEditorSegmentSendBackMessages } from "./content-editor-segment-send-back.messages";
import { contentEditorSegmentEditsMessages } from "./content-editor-segment-edits.messages";

export const ContentEditorSegmentActionsMenu = observer(function ContentEditorSegmentActionsMenu({
  segmentShareUrl = null,
  onAddToIssueSheet,
  isAddToIssueSheetDisabled = false,
  activity,
  leadingItems,
  segment,
  className,
}: {
  segmentShareUrl?: string | null;
  onAddToIssueSheet?: () => void;
  isAddToIssueSheetDisabled?: boolean;
  activity?: SegmentActivitySelection;
  /** Menu items for the string's own edits, listed first (Compact rows move them here). */
  leadingItems?: ReactNode;
  /** The string the menu is for, so it can offer split and join where they apply. */
  segment?: ContentEditorSegment;
  className?: string;
}) {
  const intl = useIntl();
  const { copy: copyLink } = useCopy({ successToast: intl.formatMessage(messages.linkCopied) });
  const segmentEditing = useContentEditorSegmentEditing();
  const selectSegment = useContentEditorSegmentEditSelection();
  const canEditSegment = Boolean(segment && segmentEditing?.canEdit(segment));
  const sendBack = useContentEditorSegmentSendBack();
  // Read the live text and status first: the React Compiler caches on them, not on `segment`.
  const targetText = segment?.targetText ?? "";
  const status = segment?.status ?? "pending";
  const canSendBack = Boolean(segment && sendBack?.canSendBack({ ...segment, targetText, status }));
  const versions = useContentEditorTranslationVersions(segment);
  const openActivity = useSegmentActivityOpener();
  const canOpenActivity = Boolean(openActivity && activity);
  const hasShareOrIssue = Boolean(segmentShareUrl || onAddToIssueSheet);

  const hasOtherItems = hasShareOrIssue || canOpenActivity || canEditSegment || canSendBack;

  if (!leadingItems && !versions && !hasOtherItems) {
    return null;
  }

  return (
    <DropdownMenu>
      <Tooltip>
        <TooltipTrigger
          render={
            <DropdownMenuTrigger
              render={
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  className={cn("shrink-0", className)}
                  aria-label={intl.formatMessage(messages.triggerAria)}
                />
              }
            />
          }
        >
          <DotsThreeIcon className="size-4" aria-hidden />
        </TooltipTrigger>
        <TooltipContent>{intl.formatMessage(messages.triggerAria)}</TooltipContent>
      </Tooltip>
      <DropdownMenuContent align="end" width="xs">
        {leadingItems ? <DropdownMenuGroup>{leadingItems}</DropdownMenuGroup> : null}
        {leadingItems && (versions || hasOtherItems) ? <DropdownMenuSeparator /> : null}
        {versions && segment ? (
          <ContentEditorTranslationVersionsMenuItems segment={segment} versions={versions} />
        ) : null}
        {versions && hasOtherItems ? <DropdownMenuSeparator /> : null}
        {canEditSegment && segment && segmentEditing ? (
          <DropdownMenuGroup>
            <DropdownMenuItem
              onClick={() => segmentEditing.requestSplit(segment, selectSegment)}
              disabled={segmentEditing.isPending}
            >
              <ScissorsIcon className="size-4" aria-hidden />
              <FormattedMessage {...contentEditorSegmentEditsMessages.splitAction} />
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() => segmentEditing.requestJoinNext(segment, selectSegment)}
              disabled={segmentEditing.isPending}
            >
              <ArrowsInLineVerticalIcon className="size-4" aria-hidden />
              <FormattedMessage {...contentEditorSegmentEditsMessages.joinAction} />
            </DropdownMenuItem>
          </DropdownMenuGroup>
        ) : null}
        {canEditSegment && canSendBack ? <DropdownMenuSeparator /> : null}
        {canSendBack && segment && sendBack ? (
          <DropdownMenuGroup>
            <DropdownMenuItem
              onClick={() => sendBack.requestSendBack(segment)}
              disabled={sendBack.isPending}
            >
              <ArrowUUpLeftIcon className="size-4" aria-hidden />
              <FormattedMessage {...contentEditorSegmentSendBackMessages.sendBackAction} />
            </DropdownMenuItem>
          </DropdownMenuGroup>
        ) : null}
        {(canEditSegment || canSendBack) && (hasShareOrIssue || canOpenActivity) ? (
          <DropdownMenuSeparator />
        ) : null}
        {hasShareOrIssue ? (
          <DropdownMenuGroup>
            {segmentShareUrl ? (
              <DropdownMenuItem onClick={() => void copyLink(segmentShareUrl)}>
                <LinkIcon className="size-4" aria-hidden />
                <FormattedMessage {...messages.copyLink} />
              </DropdownMenuItem>
            ) : null}
            {onAddToIssueSheet ? (
              <DropdownMenuItem onClick={onAddToIssueSheet} disabled={isAddToIssueSheetDisabled}>
                <ChatTextIcon className="size-4" aria-hidden />
                <FormattedMessage {...contentEditorEditorPanelMessages.addToIssueSheet} />
              </DropdownMenuItem>
            ) : null}
          </DropdownMenuGroup>
        ) : null}
        {hasShareOrIssue && canOpenActivity ? <DropdownMenuSeparator /> : null}
        {canOpenActivity && openActivity && activity ? (
          <DropdownMenuGroup>
            <DropdownMenuItem onClick={() => openActivity(activity)}>
              <ClockCounterClockwiseIcon className="size-4" aria-hidden />
              <FormattedMessage {...messages.activity} />
            </DropdownMenuItem>
          </DropdownMenuGroup>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
});
