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
  ArrowSquareInIcon,
  ArrowsInLineVerticalIcon,
  ArrowUUpLeftIcon,
  CheckIcon,
  ClockCounterClockwiseIcon,
  CopyIcon,
  EraserIcon,
  EyeIcon,
  EyeSlashIcon,
  LinkIcon,
  RulerIcon,
  ScissorsIcon,
  TagIcon,
  TrashIcon,
  XIcon,
} from "@phosphor-icons/react";
import { JobsIcon, PadlockIcon, QueriesIcon, OpenPadlockIcon } from "@/components/ui/app-icons";
import { useCopyStringLink } from "@/packages/content-editor/showing-results/use-copy-string-link";
import { formatLocaleDisplayName } from "@/lib/i18n/locale-display-names.messages";
import { isContentEditorSegmentReadOnly } from "@/packages/strings/describing-strings/read-only";
import { sharedMaxLength } from "@/packages/strings/describing-strings/shared-max-length";
import { observer } from "mobx-react-lite";
import { createContext, useContext, type MouseEvent, type ReactNode } from "react";
import { useIntl } from "react-intl";

import { useSegmentActivityOpener } from "@/packages/content-editor/viewing-activity/activity-opener";
import { contentEditorSegmentActionsMessages } from "@/packages/content-editor/changing-strings/string-actions.messages";
import { stringTextActionsMessages } from "@/packages/content-editor/changing-strings/string-actions.messages";
import { contentEditorSourceReviewMessages } from "@/packages/strings/describing-strings/source-review.messages";
import type {
  ContentEditorSegment,
  ContentEditorSegmentStatus,
} from "@/packages/strings/describing-strings/string-types";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuContextTrigger,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  type DropdownMenuController,
} from "@/components/ui/dropdown-menu";

import { wantsNativeMenu } from "@/components/ui/row-menu";
import { contentEditorSegmentSendBackMessages } from "@/packages/content-editor/changing-strings/send-back.messages";
import { useContentEditorSegmentSendBack } from "@/packages/content-editor/changing-strings/send-back";
import { useContentEditorSegmentEditing } from "@/packages/content-editor/changing-strings/split-and-join";
import { contentEditorSegmentEditsMessages } from "@/packages/content-editor/changing-strings/split-and-join.messages";
import { SegmentStatusBadge } from "@/packages/strings/describing-strings/string-status";

import { contentEditorRowContextMenuMessages as messages } from "./row-context-menu.messages";

/** What a right-click can do to the ticked strings. Absent actions are not offered. */
export type ContentEditorRowMenuSelectionActions = {
  /** Read inside an observer, so the menu follows the ticked set. */
  getCheckedSegmentIds: () => ReadonlySet<string>;
  checkForRowMenu: (segmentId: string) => void;
  /** Called when the menu closes; undoes a tick the menu made outside Select mode. */
  releaseRowMenu: () => void;
  clearChecked: () => void;
  approve?: () => void;
  hide?: () => void;
  unhide?: () => void;
  lock?: () => void;
  unlock?: () => void;
  approveSource?: () => void;
  editLabels?: () => void;
  editLimit?: () => void;
  deleteComments?: () => void;
  createTask?: () => void;
  /** The link to a string, or null when it has none. */
  shareUrlOf?: (segment: ContentEditorSegment) => string | null;
};

const RowMenuSelectionContext = createContext<ContentEditorRowMenuSelectionActions | null>(null);

export const ContentEditorRowMenuProvider = RowMenuSelectionContext.Provider;

export function useContentEditorRowMenuSelection() {
  return useContext(RowMenuSelectionContext);
}

/** Edits of the one string the menu was opened on. */
export type ContentEditorRowMenuStringActions = {
  findSegment: (segmentId: string) => ContentEditorSegment | undefined;
  /** Every form of a plural row that keeps one string per form; undefined for other rows. */
  pluralFormsOf?: (segmentId: string) => readonly ContentEditorSegment[] | undefined;
  /** Opens the string. */
  focus: (segmentId: string) => void;
  isOpen: (segmentId: string) => boolean;
  approve?: (segmentId: string) => void;
  targetChange?: (segmentId: string, value: string) => void;
  addToIssueSheet?: (segmentId: string) => void;
  /**
   * For a row with every language: the translation the menu opened on, or no `locale` when it opened
   * on the key or the source. The status, the lock and queries are of the string's own
   * `targetLocale` only, so the menu leaves them out on other languages.
   */
  cell?: {
    locale: string | null;
    openIn?: (segment: ContentEditorSegment, locale: string) => void;
  };
};

/** One row's right-click area. Opening it ticks the row unless it is already ticked. */
export function ContentEditorRowMenuArea({
  controller,
  segmentId,
  onOpen,
  outline,
  children,
}: {
  controller: DropdownMenuController<string>;
  segmentId: string;
  onOpen: (segmentId: string) => void;
  /** Off when the row marks itself while its parent has `data-open`. */
  outline?: boolean;
  children: ReactNode;
}) {
  return (
    <DropdownMenuContextTrigger
      controller={controller}
      payload={segmentId}
      outline={outline}
      onContextMenuCapture={(event: MouseEvent<HTMLDivElement>) => {
        if (wantsNativeMenu(event)) event.stopPropagation();
      }}
      onContextMenu={() => onOpen(segmentId)}
    >
      {children}
    </DropdownMenuContextTrigger>
  );
}

/** The status of a string. Until its translation loads, what the list said about it. */
function knownStatus({
  status,
  targetText,
  targetStatus,
}: ContentEditorSegment): ContentEditorSegmentStatus {
  if (status !== "pending" || targetText !== "") return status;
  if (targetStatus === "approved") return "reviewed";
  return targetStatus === "translated" ? "needs_review" : "pending";
}

/** There is nothing to approve yet. An image or a video says so in its own way. */
function isWithoutTranslation(segment: ContentEditorSegment) {
  return (
    (segment.contentKind ?? "text") === "text" &&
    segment.targetText.trim() === "" &&
    knownStatus(segment) === "pending"
  );
}

/** The status that all of the strings have, or null when they differ. */
function sharedStatus(segments: readonly ContentEditorSegment[]) {
  const statuses = new Set(segments.map(knownStatus));
  const [first] = statuses;
  return statuses.size === 1 && first ? first : null;
}

function RowMenuItem({
  icon,
  label,
  current,
  variant,
  disabled,
  onSelect,
}: {
  icon: ReactNode;
  label: string;
  /** What the item changes is set to now. */
  current?: ReactNode;
  variant?: "destructive";
  disabled?: boolean;
  onSelect: () => void;
}) {
  return (
    <DropdownMenuItem
      label={label}
      current={current}
      variant={variant}
      disabled={disabled}
      onSelect={onSelect}
    >
      {icon}
      {label}
    </DropdownMenuItem>
  );
}

/** The one menu every row opens: one string's edits, or the ticked strings' bulk actions. */
export const ContentEditorRowContextMenu = observer(function ContentEditorRowContextMenu({
  controller,
  selection,
  row,
}: {
  controller: DropdownMenuController<string>;
  selection: ContentEditorRowMenuSelectionActions;
  row: ContentEditorRowMenuStringActions;
}) {
  const intl = useIntl();
  const count = Math.max(selection.getCheckedSegmentIds().size, 1);

  return (
    <DropdownMenu
      controller={controller}
      onOpenChange={(open) => {
        // Shift+F10 opens without a pointer event, so tick the row here too.
        const segmentId = controller.getPayload();
        if (open && segmentId) selection.checkForRowMenu(segmentId);
        if (!open) selection.releaseRowMenu();
      }}
    >
      <DropdownMenuContent<string>
        aria-label={intl.formatMessage(messages.menuLabel, { count })}
        collisionPadding={8}
        fadeIn={false}
        // The row it opened on has no focus of its own; returning focus to whatever had it
        // before would open that row again.
        finalFocus="none"
      >
        {(state) =>
          state.payload ? (
            <RowMenuItems segmentId={state.payload} selection={selection} row={row} />
          ) : null
        }
      </DropdownMenuContent>
    </DropdownMenu>
  );
});

const RowMenuItems = observer(function RowMenuItems({
  segmentId,
  selection,
  row,
}: {
  segmentId: string;
  selection: ContentEditorRowMenuSelectionActions;
  row: ContentEditorRowMenuStringActions;
}) {
  const intl = useIntl();
  const openActivity = useSegmentActivityOpener();
  const segmentEditing = useContentEditorSegmentEditing();
  const sendBack = useContentEditorSegmentSendBack();
  const checked = selection.getCheckedSegmentIds();
  const count = Math.max(checked.size, 1);
  const single = count === 1;
  const segment = row.findSegment(segmentId);
  const cellLocale = row.cell?.locale ?? null;
  const isOwnLanguage = !row.cell || cellLocale === segment?.targetLocale;
  const selected = single
    ? segment
      ? [segment]
      : []
    : [...checked].flatMap((id) => row.findSegment(id) ?? []);
  // Approve covers every form of a plural row, as the row's own Approve button does.
  const approvable = (single && row.pluralFormsOf?.(segmentId)) || selected;
  const anyHidden = selected.some((item) => item.isHidden);
  const anyVisible = selected.some((item) => !item.isHidden);
  const anyLocked = selected.some((item) => item.isLocked);
  const anyUnlocked = selected.some((item) => !item.isLocked);
  const anyToApprove = approvable.some(
    (item) =>
      knownStatus(item) !== "reviewed" &&
      !isWithoutTranslation(item) &&
      !isContentEditorSegmentReadOnly(item),
  );
  const label = (descriptor: (typeof messages)[keyof typeof messages]) =>
    intl.formatMessage(descriptor, { count });

  const approveOwn = single && row.approve ? () => row.approve?.(segmentId) : selection.approve;
  // Ticking a plural row from its menu ticks one form, so only `row.approve` can take them all.
  const missesPluralForms = single && !row.approve && Boolean(row.pluralFormsOf?.(segmentId));
  const approve = isOwnLanguage && !missesPluralForms ? approveOwn : undefined;
  const shareUrl = single && segment ? (selection.shareUrlOf?.(segment) ?? null) : null;
  const canEditText =
    single && segment && row.targetChange && !isContentEditorSegmentReadOnly(segment)
      ? row.targetChange
      : undefined;

  const copyLink = useCopyStringLink();

  const status = sharedStatus(approvable.length > 0 ? approvable : selected);
  const statusValue = status ? <SegmentStatusBadge status={status} /> : undefined;
  const limit = sharedMaxLength(selected);
  const canSplit = Boolean(single && segment && segmentEditing?.canEdit(segment));
  const canSendBack = Boolean(isOwnLanguage && single && segment && sendBack?.canSendBack(segment));

  const openIn = row.cell?.openIn;
  const openItems = row.cell ? (
    single && segment && cellLocale && openIn ? (
      <RowMenuItem
        icon={<ArrowSquareInIcon aria-hidden />}
        label={intl.formatMessage(messages.openInLanguage, {
          language: formatLocaleDisplayName(intl, cellLocale),
        })}
        onSelect={() => openIn(segment, cellLocale)}
      />
    ) : null
  ) : single && segment && !row.isOpen(segmentId) ? (
    <RowMenuItem
      icon={<ArrowSquareInIcon aria-hidden />}
      label={intl.formatMessage(messages.open)}
      onSelect={() => row.focus(segmentId)}
    />
  ) : null;

  const reviewItems = [
    selection.approveSource && selected.some((item) => item.sourceReviewPending) ? (
      <RowMenuItem
        key="approve-source"
        icon={<CheckIcon aria-hidden className="text-success" />}
        label={intl.formatMessage(contentEditorSourceReviewMessages.approve)}
        onSelect={selection.approveSource}
      />
    ) : null,
    approve && anyToApprove ? (
      <RowMenuItem
        key="approve"
        icon={<CheckIcon aria-hidden className="text-success" />}
        label={label(messages.approve)}
        current={statusValue}
        onSelect={approve}
      />
    ) : null,
    canSendBack && segment && sendBack ? (
      <RowMenuItem
        key="send-back"
        icon={<ArrowUUpLeftIcon aria-hidden className="text-warning" />}
        label={intl.formatMessage(contentEditorSegmentSendBackMessages.sendBackAction)}
        // Approve already says it.
        current={approve && anyToApprove ? undefined : statusValue}
        disabled={sendBack.isPending}
        onSelect={() => sendBack.requestSendBack(segment)}
      />
    ) : null,
  ].filter(Boolean);

  const textItems =
    single && segment
      ? [
          canEditText ? (
            <RowMenuItem
              key="copy-source"
              icon={<CopyIcon aria-hidden />}
              label={intl.formatMessage(stringTextActionsMessages.copySource)}
              onSelect={() => canEditText(segmentId, segment.sourceText)}
            />
          ) : null,
          canEditText && segment.targetText.length > 0 ? (
            <RowMenuItem
              key="clear"
              icon={<EraserIcon aria-hidden />}
              label={intl.formatMessage(stringTextActionsMessages.clearTarget)}
              onSelect={() => canEditText(segmentId, "")}
            />
          ) : null,
          canSplit && segmentEditing ? (
            <RowMenuItem
              key="split"
              icon={<ScissorsIcon aria-hidden />}
              label={intl.formatMessage(contentEditorSegmentEditsMessages.splitAction)}
              disabled={segmentEditing.isPending}
              onSelect={() => segmentEditing.requestSplit(segment, row.focus)}
            />
          ) : null,
          canSplit && segmentEditing ? (
            <RowMenuItem
              key="join"
              icon={<ArrowsInLineVerticalIcon aria-hidden />}
              label={intl.formatMessage(contentEditorSegmentEditsMessages.joinAction)}
              disabled={segmentEditing.isPending}
              onSelect={() => segmentEditing.requestJoinNext(segment, row.focus)}
            />
          ) : null,
        ].filter(Boolean)
      : [];

  const organiseItems = [
    isOwnLanguage && selection.lock && anyUnlocked ? (
      <RowMenuItem
        key="lock"
        icon={<PadlockIcon aria-hidden className="text-warning" />}
        label={label(messages.lock)}
        onSelect={selection.lock}
      />
    ) : null,
    isOwnLanguage && selection.unlock && anyLocked ? (
      <RowMenuItem
        key="unlock"
        icon={<OpenPadlockIcon aria-hidden className="text-warning" />}
        label={label(messages.unlock)}
        onSelect={selection.unlock}
      />
    ) : null,
    selection.hide && anyVisible ? (
      <RowMenuItem
        key="hide"
        icon={<EyeSlashIcon aria-hidden />}
        label={label(messages.hide)}
        onSelect={selection.hide}
      />
    ) : null,
    selection.unhide && anyHidden ? (
      <RowMenuItem
        key="unhide"
        icon={<EyeIcon aria-hidden />}
        label={label(messages.unhide)}
        onSelect={selection.unhide}
      />
    ) : null,
    selection.editLabels ? (
      <RowMenuItem
        key="labels"
        icon={<TagIcon aria-hidden />}
        label={intl.formatMessage(messages.labels)}
        onSelect={selection.editLabels}
      />
    ) : null,
    selection.editLimit ? (
      <RowMenuItem
        key="limit"
        icon={<RulerIcon aria-hidden />}
        label={intl.formatMessage(messages.characterLimit)}
        current={limit ? intl.formatNumber(limit) : undefined}
        onSelect={selection.editLimit}
      />
    ) : null,
    selection.createTask ? (
      <RowMenuItem
        key="task"
        icon={<JobsIcon aria-hidden />}
        label={intl.formatMessage(messages.createTask)}
        onSelect={selection.createTask}
      />
    ) : null,
    isOwnLanguage && selection.deleteComments ? (
      <RowMenuItem
        key="delete-comments"
        icon={<TrashIcon aria-hidden />}
        label={intl.formatMessage(messages.deleteComments)}
        variant="destructive"
        onSelect={selection.deleteComments}
      />
    ) : null,
  ].filter(Boolean);

  const followItems =
    single && segment
      ? [
          isOwnLanguage && row.addToIssueSheet ? (
            <RowMenuItem
              key="issue"
              icon={<QueriesIcon aria-hidden />}
              label={intl.formatMessage(stringTextActionsMessages.addToIssueSheet)}
              onSelect={() => row.addToIssueSheet?.(segmentId)}
            />
          ) : null,
          openActivity ? (
            <RowMenuItem
              key="activity"
              icon={<ClockCounterClockwiseIcon aria-hidden />}
              label={intl.formatMessage(contentEditorSegmentActionsMessages.activity)}
              onSelect={() =>
                openActivity({
                  segmentId,
                  sourcePath: segment.sourcePath,
                  targetLocale: cellLocale ?? segment.targetLocale,
                  label: segment.key,
                })
              }
            />
          ) : null,
          shareUrl ? (
            <RowMenuItem
              key="link"
              icon={<LinkIcon aria-hidden />}
              label={intl.formatMessage(contentEditorSegmentActionsMessages.copyLink)}
              onSelect={() => void copyLink(segmentId, shareUrl)}
            />
          ) : null,
        ].filter(Boolean)
      : [];

  const clearItems = single ? null : (
    <RowMenuItem
      icon={<XIcon aria-hidden />}
      label={intl.formatMessage(messages.clearSelection)}
      onSelect={selection.clearChecked}
    />
  );

  const groups = [
    { id: "open", items: openItems },
    { id: "review", items: reviewItems },
    { id: "text", items: textItems },
    { id: "organise", items: organiseItems },
    { id: "follow", items: followItems },
    { id: "clear", items: clearItems },
  ].filter(({ items }) => (Array.isArray(items) ? items.length > 0 : items !== null));

  return (
    <>
      {single ? null : (
        <DropdownMenuGroup>
          <DropdownMenuLabel>{label(messages.selectedStrings)}</DropdownMenuLabel>
        </DropdownMenuGroup>
      )}
      {groups.map((group, index) => (
        <DropdownMenuGroup key={group.id}>
          {index > 0 ? <DropdownMenuSeparator /> : null}
          {group.items}
        </DropdownMenuGroup>
      ))}
    </>
  );
});
