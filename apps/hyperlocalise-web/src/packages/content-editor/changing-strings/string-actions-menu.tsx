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
import { JobsIcon, QueriesIcon } from "@/components/ui/app-icons";
import {
  ClockCounterClockwiseIcon,
  LinkIcon,
  DotsThreeIcon,
  ScissorsIcon,
  ArrowsInLineVerticalIcon,
  ArrowUUpLeftIcon,
  EyeIcon,
  EyeSlashIcon,
  RulerIcon,
  TagIcon,
} from "@phosphor-icons/react";
import type { ReactNode } from "react";
import { observer } from "mobx-react-lite";
import { FormattedMessage, useIntl } from "react-intl";

import {
  useSegmentActivityOpener,
  type SegmentActivitySelection,
} from "@/packages/content-editor/viewing-activity/activity-opener";
import { contentEditorSegmentActionsMessages as messages } from "@/packages/content-editor/changing-strings/string-actions.messages";
import { stringTextActionsMessages } from "@/packages/content-editor/changing-strings/string-actions.messages";
import { Button } from "@/components/ui/button";
import { useCopyStringLink } from "@/packages/content-editor/showing-results/use-copy-string-link";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { ContentEditorSegment } from "@/packages/strings/describing-strings/string-types";
import {
  ContentEditorShowChangesMenuItem,
  type ContentEditorChangesToggle,
} from "@/packages/content-editor/comparing-versions/show-changes";

import { useContentEditorRowMenuSelection } from "@/packages/content-editor/editing-side-by-side/row-context-menu";
import { contentEditorRowContextMenuMessages } from "@/packages/content-editor/editing-side-by-side/row-context-menu.messages";
import { useContentEditorSegmentEditing } from "@/packages/content-editor/changing-strings/split-and-join";
import { useContentEditorSegmentSendBack } from "@/packages/content-editor/changing-strings/send-back";
import { contentEditorSegmentSendBackMessages } from "@/packages/content-editor/changing-strings/send-back.messages";
import { contentEditorSegmentEditsMessages } from "@/packages/content-editor/changing-strings/split-and-join.messages";

/**
 * What a right-click on the string also offers to people who manage strings. Null while other
 * strings are ticked, because these actions go to every ticked string.
 */
function useStringManagement(segment: ContentEditorSegment | undefined) {
  const selection = useContentEditorRowMenuSelection();
  if (!selection || !segment) return null;
  const ticked = selection.getCheckedSegmentIds();
  if (ticked.size > (ticked.has(segment.id) ? 1 : 0)) return null;
  const onThisString = (action: (() => void) | undefined) =>
    action &&
    (() => {
      selection.checkForRowMenu(segment.id);
      action();
      selection.releaseRowMenu();
    });
  const toggleHidden = onThisString(segment.isHidden ? selection.unhide : selection.hide);
  const editLabels = onThisString(selection.editLabels);
  const createTask = onThisString(selection.createTask);
  const editLimit = onThisString(selection.editLimit);
  return toggleHidden || editLabels || editLimit || createTask
    ? { toggleHidden, editLabels, editLimit, createTask }
    : null;
}

export const ContentEditorSegmentActionsMenu = observer(function ContentEditorSegmentActionsMenu({
  segmentShareUrl = null,
  onAddToIssueSheet,
  isAddToIssueSheetDisabled = false,
  activity,
  leadingItems,
  segment,
  size = "icon-sm",
  changesToggle = null,
  onSelectString: selectSegment,
}: {
  segmentShareUrl?: string | null;
  onAddToIssueSheet?: () => void;
  isAddToIssueSheetDisabled?: boolean;
  activity?: SegmentActivitySelection;
  /** Menu items for the string's own edits, listed first (Compact rows move them here). */
  leadingItems?: ReactNode;
  /** The string the menu is for, so it can offer split and join where they apply. */
  segment?: ContentEditorSegment;
  /** `icon-2xs` for a condensed row. */
  size?: "icon-sm" | "icon-2xs";
  /** Shows and hides what changed in the translation, for a string with earlier versions. */
  changesToggle?: ContentEditorChangesToggle | null;
  /** Opens the first of the new strings after a split or a join. */
  onSelectString?: (segmentId: string) => void;
}) {
  const intl = useIntl();
  const copyLink = useCopyStringLink();
  const segmentEditing = useContentEditorSegmentEditing();
  const canEditSegment = Boolean(segment && segmentEditing?.canEdit(segment));
  const sendBack = useContentEditorSegmentSendBack();
  // Read the live text and status first: the React Compiler caches on them, not on `segment`.
  const targetText = segment?.targetText ?? "";
  const status = segment?.status ?? "pending";
  const canSendBack = Boolean(segment && sendBack?.canSendBack({ ...segment, targetText, status }));
  const openActivity = useSegmentActivityOpener();
  const canOpenActivity = Boolean(openActivity && activity);
  const hasShareOrIssue = Boolean(segmentShareUrl || onAddToIssueSheet);

  const manage = useStringManagement(segment);

  const hasOtherItems =
    manage !== null || hasShareOrIssue || canOpenActivity || canEditSegment || canSendBack;

  if (!leadingItems && !changesToggle && !hasOtherItems) {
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
                  size={size}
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
        {leadingItems && (changesToggle || hasOtherItems) ? <DropdownMenuSeparator /> : null}
        {changesToggle ? (
          <DropdownMenuGroup>
            <ContentEditorShowChangesMenuItem changes={changesToggle} />
          </DropdownMenuGroup>
        ) : null}
        {changesToggle && hasOtherItems ? <DropdownMenuSeparator /> : null}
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
        {manage && (canEditSegment || canSendBack) ? <DropdownMenuSeparator /> : null}
        {manage ? (
          <DropdownMenuGroup>
            {manage.toggleHidden ? (
              <DropdownMenuItem onClick={manage.toggleHidden}>
                {segment?.isHidden ? <EyeIcon aria-hidden /> : <EyeSlashIcon aria-hidden />}
                <FormattedMessage
                  {...(segment?.isHidden
                    ? contentEditorRowContextMenuMessages.unhide
                    : contentEditorRowContextMenuMessages.hide)}
                  values={{ count: 1 }}
                />
              </DropdownMenuItem>
            ) : null}
            {manage.editLabels ? (
              <DropdownMenuItem onClick={manage.editLabels}>
                <TagIcon aria-hidden />
                <FormattedMessage {...contentEditorRowContextMenuMessages.labels} />
              </DropdownMenuItem>
            ) : null}
            {manage.editLimit ? (
              <DropdownMenuItem onClick={manage.editLimit}>
                <RulerIcon aria-hidden />
                <FormattedMessage {...contentEditorRowContextMenuMessages.characterLimit} />
              </DropdownMenuItem>
            ) : null}
            {manage.createTask ? (
              <DropdownMenuItem onClick={manage.createTask}>
                <JobsIcon aria-hidden />
                <FormattedMessage {...contentEditorRowContextMenuMessages.createTask} />
              </DropdownMenuItem>
            ) : null}
          </DropdownMenuGroup>
        ) : null}
        {(manage || canEditSegment || canSendBack) && (hasShareOrIssue || canOpenActivity) ? (
          <DropdownMenuSeparator />
        ) : null}
        {hasShareOrIssue ? (
          <DropdownMenuGroup>
            {segmentShareUrl ? (
              <DropdownMenuItem
                onClick={() => void copyLink(segment?.id ?? activity?.segmentId, segmentShareUrl)}
              >
                <LinkIcon className="size-4" aria-hidden />
                <FormattedMessage {...messages.copyLink} />
              </DropdownMenuItem>
            ) : null}
            {onAddToIssueSheet ? (
              <DropdownMenuItem onClick={onAddToIssueSheet} disabled={isAddToIssueSheetDisabled}>
                <QueriesIcon className="size-4" aria-hidden />
                <FormattedMessage {...stringTextActionsMessages.addToIssueSheet} />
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
