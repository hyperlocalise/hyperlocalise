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
import { isContentEditorSegmentReadOnly } from "@/components/content-editor/shared/content-editor-segment-read-only";
import {
  ChatTextIcon,
  CheckIcon,
  ClockCounterClockwiseIcon,
  CopyIcon,
  EraserIcon,
  EyeIcon,
  EyeSlashIcon,
  LinkIcon,
  ListChecksIcon,
  LockIcon,
  LockOpenIcon,
  TagIcon,
  XIcon,
} from "@phosphor-icons/react";
import {
  Menu,
  MenuContent,
  MenuContextTrigger,
  MenuGroup,
  MenuItem,
  MenuSeparator,
  type MenuController,
} from "@ui-sdk/react/menu";
import { observer } from "mobx-react-lite";
import {
  createContext,
  useContext,
  type MouseEvent,
  type ReactNode,
  type SyntheticEvent,
} from "react";
import { useIntl } from "react-intl";
import { toast } from "sonner";

import { useSegmentActivityOpener } from "@/components/content-editor/activity-log/content-editor-segment-activity";
import { contentEditorSegmentActionsMessages } from "@/components/content-editor/shared/content-editor-chrome.messages";
import { contentEditorEditorPanelMessages } from "@/components/content-editor/shared/content-editor.messages";
import type { ContentEditorSegment } from "@/components/content-editor/shared/types";
import { usePopoutPortalContainer } from "@/components/ui/popout-document";
import { cn } from "@/lib/primitives/cn";

import { contentEditorRowContextMenuMessages as messages } from "./content-editor-row-context-menu.messages";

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
  editLabels?: () => void;
  createTask?: () => void;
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
  focus: (segmentId: string) => void;
  approve?: (segmentId: string) => void;
  targetChange?: (segmentId: string, value: string) => void;
  addToIssueSheet?: (segmentId: string) => void;
  /** The string's link, known once it is the open row. */
  shareUrlFor: (segmentId: string) => string | null;
};

const EDITABLE_TARGET_SELECTOR =
  'input, textarea, select, [contenteditable="true"], [contenteditable=""]';

/**
 * Leaves the browser's own menu where it is more useful than ours: in a text field, where
 * it offers spelling fixes and paste, and over text the person has selected, to copy it.
 */
function wantsNativeMenu(event: SyntheticEvent) {
  const target = event.target;
  if (target instanceof Element && target.closest(EDITABLE_TARGET_SELECTOR)) return true;
  const selection = target instanceof Node ? target.ownerDocument?.getSelection() : null;
  return Boolean(
    selection &&
    !selection.isCollapsed &&
    event.currentTarget instanceof Node &&
    event.currentTarget.contains(selection.anchorNode),
  );
}

/** One row's right-click area. Opening it ticks the row unless it is already ticked. */
export function ContentEditorRowMenuArea({
  controller,
  segmentId,
  onOpen,
  children,
}: {
  controller: MenuController<string>;
  segmentId: string;
  onOpen: (segmentId: string) => void;
  children: ReactNode;
}) {
  return (
    <MenuContextTrigger
      controller={controller}
      payload={segmentId}
      onContextMenuCapture={(event: MouseEvent<HTMLDivElement>) => {
        if (wantsNativeMenu(event)) event.stopPropagation();
      }}
      onContextMenu={() => onOpen(segmentId)}
      // Marks the row the menu acts on. An outline takes no space, so nothing moves.
      className="data-open:outline-2 data-open:-outline-offset-2 data-open:outline-primary/50"
    >
      {children}
    </MenuContextTrigger>
  );
}

const ITEM_CLASS_NAME =
  "relative flex cursor-default items-center gap-2.5 rounded-xl px-3 py-2 text-sm outline-hidden select-none data-highlighted:bg-accent data-highlighted:text-accent-foreground data-disabled:pointer-events-none data-disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0";

function RowMenuItem({
  icon,
  label,
  onSelect,
}: {
  icon: ReactNode;
  label: string;
  onSelect: () => void;
}) {
  return (
    <MenuItem className={ITEM_CLASS_NAME} label={label} onSelect={onSelect}>
      {icon}
      {label}
    </MenuItem>
  );
}

/** The one menu every row opens: one string's edits, or the ticked strings' bulk actions. */
export const ContentEditorRowContextMenu = observer(function ContentEditorRowContextMenu({
  controller,
  selection,
  row,
}: {
  controller: MenuController<string>;
  selection: ContentEditorRowMenuSelectionActions;
  row: ContentEditorRowMenuStringActions;
}) {
  const intl = useIntl();
  const container = usePopoutPortalContainer();
  const count = Math.max(selection.getCheckedSegmentIds().size, 1);

  return (
    <Menu
      controller={controller}
      onOpenChange={(open) => {
        // Shift+F10 opens without a pointer event, so tick the row here too.
        const segmentId = controller.getPayload();
        if (open && segmentId) selection.checkForRowMenu(segmentId);
        if (!open) selection.releaseRowMenu();
      }}
    >
      <MenuContent<string>
        aria-label={intl.formatMessage(messages.menuLabel, { count })}
        container={container}
        collisionPadding={8}
        // The row it opened on has no focus of its own; returning focus to whatever had it
        // before would open that row again.
        finalFocus="none"
        className={cn(
          "z-popover max-h-(--available-height) min-w-52 overflow-y-auto rounded-2xl bg-popover p-1 text-popover-foreground shadow-floating ring-1 ring-border outline-none",
          "transition-opacity duration-100 ease-out-quint data-ending-style:opacity-0",
        )}
      >
        {(state) =>
          state.payload ? (
            <RowMenuItems segmentId={state.payload} selection={selection} row={row} />
          ) : null
        }
      </MenuContent>
    </Menu>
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
  const checked = selection.getCheckedSegmentIds();
  const count = Math.max(checked.size, 1);
  const single = count === 1;
  const segment = row.findSegment(segmentId);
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
    (item) => item.status !== "reviewed" && !isContentEditorSegmentReadOnly(item),
  );
  const label = (descriptor: (typeof messages)[keyof typeof messages]) =>
    intl.formatMessage(descriptor, { count });

  const approve = single && row.approve ? () => row.approve?.(segmentId) : selection.approve;
  const shareUrl = single ? row.shareUrlFor(segmentId) : null;
  const canEditText =
    single && segment && row.targetChange && !isContentEditorSegmentReadOnly(segment)
      ? row.targetChange
      : undefined;

  const copyLink = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      toast.success(intl.formatMessage(contentEditorSegmentActionsMessages.linkCopied));
    } catch {
      toast.error(intl.formatMessage(contentEditorSegmentActionsMessages.linkCopyFailed));
    }
  };

  const reviewItems = [
    approve && anyToApprove ? (
      <RowMenuItem
        key="approve"
        icon={<CheckIcon aria-hidden />}
        label={label(messages.approve)}
        onSelect={approve}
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
    selection.lock && anyUnlocked ? (
      <RowMenuItem
        key="lock"
        icon={<LockIcon aria-hidden />}
        label={label(messages.lock)}
        onSelect={selection.lock}
      />
    ) : null,
    selection.unlock && anyLocked ? (
      <RowMenuItem
        key="unlock"
        icon={<LockOpenIcon aria-hidden />}
        label={label(messages.unlock)}
        onSelect={selection.unlock}
      />
    ) : null,
  ].filter(Boolean);

  const stringItems =
    single && segment
      ? [
          canEditText ? (
            <RowMenuItem
              key="copy-source"
              icon={<CopyIcon aria-hidden />}
              label={intl.formatMessage(contentEditorEditorPanelMessages.copySource)}
              onSelect={() => canEditText(segmentId, segment.sourceText)}
            />
          ) : null,
          canEditText && segment.targetText.length > 0 ? (
            <RowMenuItem
              key="clear"
              icon={<EraserIcon aria-hidden />}
              label={intl.formatMessage(contentEditorEditorPanelMessages.clearTarget)}
              onSelect={() => canEditText(segmentId, "")}
            />
          ) : null,
          shareUrl ? (
            <RowMenuItem
              key="link"
              icon={<LinkIcon aria-hidden />}
              label={intl.formatMessage(contentEditorSegmentActionsMessages.copyLink)}
              onSelect={() => void copyLink(shareUrl)}
            />
          ) : null,
          row.addToIssueSheet ? (
            <RowMenuItem
              key="issue"
              icon={<ChatTextIcon aria-hidden />}
              label={intl.formatMessage(contentEditorEditorPanelMessages.addToIssueSheet)}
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
                  targetLocale: segment.targetLocale,
                  label: segment.key,
                })
              }
            />
          ) : null,
        ].filter(Boolean)
      : [];

  const organiseItems = [
    selection.editLabels ? (
      <RowMenuItem
        key="labels"
        icon={<TagIcon aria-hidden />}
        label={intl.formatMessage(messages.labels)}
        onSelect={selection.editLabels}
      />
    ) : null,
    selection.createTask ? (
      <RowMenuItem
        key="task"
        icon={<ListChecksIcon aria-hidden />}
        label={intl.formatMessage(messages.createTask)}
        onSelect={selection.createTask}
      />
    ) : null,
    single ? null : (
      <RowMenuItem
        key="clear-selection"
        icon={<XIcon aria-hidden />}
        label={intl.formatMessage(messages.clearSelection)}
        onSelect={selection.clearChecked}
      />
    ),
  ].filter(Boolean);

  const groups = [
    { id: "review", items: reviewItems },
    { id: "string", items: stringItems },
    { id: "organise", items: organiseItems },
  ].filter((group) => group.items.length > 0);

  return (
    <>
      {groups.map((group, index) => (
        <MenuGroup key={group.id}>
          {index > 0 ? <MenuSeparator className="-mx-1 my-1 h-px bg-border/50" /> : null}
          {group.items}
        </MenuGroup>
      ))}
    </>
  );
});
