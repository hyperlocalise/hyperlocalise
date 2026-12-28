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
import type { ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button, ButtonChevron } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Box } from "@/components/ui/layout/box";
import { OperationProgress } from "@/components/ui/operation-progress";
import { formatLocaleDisplayName } from "@/lib/i18n/locale-display-names.messages";
import { contentEditorSourceReviewMessages } from "@/packages/strings/describing-strings/source-review.messages";

import type { ContentEditorBulkAction } from "./bulk-actions";
import {
  bulkActionMessages,
  contentEditorBulkBarMessages,
  contentEditorBulkProgressMessages,
} from "./bulk-actions.messages";

const BULK_ACTION_LABELS = {
  approve: contentEditorBulkProgressMessages.approve,
  skip: contentEditorBulkProgressMessages.skip,
  hide: contentEditorBulkProgressMessages.hide,
  unhide: contentEditorBulkProgressMessages.unhide,
  lock: contentEditorBulkProgressMessages.lock,
  unlock: contentEditorBulkProgressMessages.unlock,
  approve_source: contentEditorBulkProgressMessages.approveSource,
} as const satisfies Record<ContentEditorBulkAction, unknown>;

/** The number of ticked strings, and what to do with all of them. */
export function ContentEditorBulkBar({
  selectedCount,
  canMutate,
  isBulkActionPending,
  bulkAction = null,
  bulkProgress,
  onStopBulkAction,
  isBulkActionStopping,
  selectAllButton,
  onClearChecked,
  onBulkApprove,
  onBulkSkip,
  onBulkHide,
  onBulkUnhide,
  onBulkLock,
  onBulkUnlock,
  onBulkApproveSource,
  actionLocale,
  onBulkCreateTask,
  onBulkEditTags,
  onBulkEditLimits,
  onBulkDeleteComments,
  onDone,
}: {
  selectedCount: number;
  canMutate: boolean;
  isBulkActionPending: boolean;
  /** The running action, which names the work beside the spinner. */
  bulkAction?: ContentEditorBulkAction | null;
  /** Left out when the action is one request, which reports no count. */
  bulkProgress?: { completed: number; total: number };
  /** Set while the running bulk action can end part way. */
  onStopBulkAction?: () => void;
  isBulkActionStopping?: boolean;
  selectAllButton: ReactNode;
  onClearChecked?: () => void;
  onBulkApprove?: () => void;
  onBulkSkip?: () => void;
  onBulkHide?: () => void;
  onBulkUnhide?: () => void;
  onBulkLock?: () => void;
  onBulkUnlock?: () => void;
  onBulkApproveSource?: () => void;
  actionLocale?: string;
  onBulkCreateTask?: () => void;
  onBulkEditTags?: () => void;
  onBulkEditLimits?: () => void;
  onBulkDeleteComments?: () => void;
  onDone: () => void;
}) {
  const intl = useIntl();
  const language = actionLocale ? formatLocaleDisplayName(intl, actionLocale) : undefined;
  const messages = bulkActionMessages;
  const moreActions = [
    {
      key: "approve-source",
      handler: onBulkApproveSource,
      message: contentEditorSourceReviewMessages.approve,
    },
    { key: "hide", handler: onBulkHide, message: messages.bulkHide },
    { key: "unhide", handler: onBulkUnhide, message: messages.bulkUnhide },
    {
      key: "lock",
      handler: onBulkLock,
      message: language ? messages.bulkLockInLanguage : messages.bulkLock,
    },
    {
      key: "unlock",
      handler: onBulkUnlock,
      message: language ? messages.bulkUnlockInLanguage : messages.bulkUnlock,
    },
    {
      key: "task",
      handler: onBulkCreateTask,
      message: messages.bulkCreateTask,
    },
    {
      key: "tags",
      handler: onBulkEditTags,
      message: bulkActionMessages.bulkEditTags,
    },
    {
      key: "limits",
      handler: onBulkEditLimits,
      onBulkDeleteComments,
      message: bulkActionMessages.bulkEditLimits,
    },
    {
      key: "delete-comments",
      handler: onBulkDeleteComments,
      message: bulkActionMessages.bulkDeleteComments,
      variant: "destructive" as const,
    },
  ].filter((action) => Boolean(action.handler));

  return (
    <div
      role="toolbar"
      aria-label={intl.formatMessage(contentEditorBulkBarMessages.barAria)}
      className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5 rounded-lg border border-border bg-muted-faint px-2 py-px"
    >
      <Box
        tagName="span"
        role="status"
        paddingX="0.5u"
        textSize="xsmall"
        textWeight="medium"
        textTone="content"
        textNumeric="tabular"
      >
        <FormattedMessage
          {...contentEditorBulkBarMessages.selectedCount}
          values={{ count: selectedCount }}
        />
      </Box>
      {selectAllButton}
      {onBulkApprove ? (
        <Button type="button" size="compact" onClick={onBulkApprove} disabled={!canMutate}>
          <FormattedMessage
            {...(language ? messages.bulkApproveInLanguage : messages.bulkApprove)}
            values={{ language }}
          />
        </Button>
      ) : null}
      {onBulkSkip ? (
        <Button
          type="button"
          variant="outline"
          size="compact"
          onClick={onBulkSkip}
          disabled={!canMutate}
        >
          <FormattedMessage {...messages.bulkSkip} />
        </Button>
      ) : null}
      {moreActions.length > 0 || onClearChecked ? (
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                type="button"
                variant="ghost"
                size="compact"
                weight="regular"
                disabled={isBulkActionPending}
              />
            }
          >
            <FormattedMessage {...contentEditorBulkBarMessages.more} />
            <ButtonChevron />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" width="2xs">
            {moreActions.length > 0 ? (
              <DropdownMenuGroup>
                {moreActions.map((action) => (
                  <DropdownMenuItem
                    key={action.key}
                    variant={action.variant}
                    onClick={action.handler}
                    disabled={!canMutate}
                  >
                    <FormattedMessage {...action.message} values={{ language }} />
                  </DropdownMenuItem>
                ))}
              </DropdownMenuGroup>
            ) : null}
            {moreActions.length > 0 && onClearChecked ? <DropdownMenuSeparator /> : null}
            {onClearChecked ? (
              <DropdownMenuGroup>
                <DropdownMenuItem onClick={onClearChecked} disabled={isBulkActionPending}>
                  <FormattedMessage {...bulkActionMessages.bulkClearSelection} />
                </DropdownMenuItem>
              </DropdownMenuGroup>
            ) : null}
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}
      {isBulkActionPending ? (
        <OperationProgress
          layout="inline"
          label={
            <FormattedMessage
              {...BULK_ACTION_LABELS[bulkAction ?? "approve"]}
              // Approved rows leave the selection, so its size shrinks during the run.
              values={{ count: bulkProgress?.total ?? selectedCount }}
            />
          }
          {...bulkProgress}
          onStop={onStopBulkAction}
          isStopping={isBulkActionStopping}
        />
      ) : null}
      <Button
        type="button"
        variant="ghost"
        size="compact"
        selfAlign="end"
        onClick={onDone}
        disabled={isBulkActionPending}
      >
        <FormattedMessage {...contentEditorBulkBarMessages.done} />
      </Button>
    </div>
  );
}
