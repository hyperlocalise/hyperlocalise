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
  BracketsCurlyIcon,
  DownloadSimpleIcon,
  EyeIcon,
  EyeSlashIcon,
  FunnelSimpleIcon,
  GearIcon,
  ListBulletsIcon,
  PaperPlaneRightIcon,
  PencilSimpleIcon,
  ScissorsIcon,
  TranslateIcon,
  TrashIcon,
  UploadSimpleIcon,
} from "@phosphor-icons/react";
import type { ContextMenuOpenContext } from "@pierre/trees";
import { Fragment, useEffect, useMemo, useRef, type ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from "@/components/ui/dropdown-menu";
import { Text } from "@/components/ui/typography";
import { UnicornIcon } from "@/components/unicorn-icon/unicorn-icon";

import { projectFileTreeContextMenuMessages as messages } from "./project-file-tree-context-menu.messages";
import type { BrowsedFile } from "./browsed-file";
import { NO_FILE_CAPABILITIES, type FileActions } from "./file-actions";

/** The tree closes its menu on a press outside elements with this. */
const TREE_MENU_ROOT = { "data-file-tree-context-menu-root": "true" };

/** Time for the tree to draw itself with its menu open. */
const TREE_REDRAW_MS = 50;

/** A right-click gives a point, and the "..." button gives its box. */
function opensAtPointer({ anchorRect }: ContextMenuOpenContext) {
  return Boolean(anchorRect) && anchorRect.width === 0 && anchorRect.height === 0;
}

function FileMenuItem({
  icon,
  children,
  hint,
  disabled = false,
  reason,
  destructive = false,
  onSelect,
}: {
  icon: ReactNode;
  children: ReactNode;
  hint?: ReactNode;
  disabled?: boolean;
  /** Why it can't be chosen. */
  reason?: string;
  destructive?: boolean;
  onSelect: () => void;
}) {
  const explained = disabled && Boolean(reason);
  return (
    <DropdownMenuItem
      align={explained ? "start" : "center"}
      variant={destructive ? "destructive" : "default"}
      disabled={disabled}
      // The tree gives focus back to its row first, so a dialog that opens can return focus there.
      onClick={() => window.setTimeout(onSelect, 0)}
    >
      {icon}
      {explained ? (
        <span className="flex min-w-0 flex-col">
          <span>{children}</span>
          <Text tagName="span" size="xsmall">
            {reason}
          </Text>
        </span>
      ) : (
        children
      )}
      {hint ? <DropdownMenuShortcut>{hint}</DropdownMenuShortcut> : null}
    </DropdownMenuItem>
  );
}

/** What can be done with a file, opened by a right-click on its row or from the "..." in it. */
export function ProjectFileTreeContextMenu<File extends BrowsedFile>({
  file,
  context,
  fileActions,
  open = true,
  onClosed,
}: {
  file: File;
  context: ContextMenuOpenContext;
  fileActions: FileActions<File>;
  /** False while the menu fades away. */
  open?: boolean;
  /** Runs once the menu has faded away. */
  onClosed?: () => void;
}) {
  const isNativeFile = !file.provider;
  const capabilities = fileActions.capabilitiesOf?.(file) ?? NO_FILE_CAPABILITIES;
  const renderAiAction = fileActions.renderAiAction ?? ((action: ReactNode) => action);
  const intl = useIntl();
  const anchor = useMemo(
    () => ({ getBoundingClientRect: () => DOMRect.fromRect(context.anchorRect) }),
    [context],
  );
  const atPointer = opensAtPointer(context);
  const menuRef = useRef<HTMLDivElement>(null);

  // The tree focuses its row again when it draws the open menu, which would leave the arrow keys
  // there.
  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => {
      const menu = menuRef.current;
      if (menu && !menu.contains(document.activeElement)) menu.focus({ preventScroll: true });
    }, TREE_REDRAW_MS);
    return () => window.clearTimeout(timer);
  }, [context, open]);

  const showSettings =
    isNativeFile &&
    Boolean(
      fileActions.onSegmentationSettings ||
      fileActions.onMessageFormatSettings ||
      fileActions.onImportSettings,
    );
  const showDelete = capabilities.showDeleteFile && Boolean(fileActions.onDeleteFile);
  const showMove = capabilities.showDeleteFile && Boolean(fileActions.onMoveFile);
  const showUseAsSource =
    isNativeFile &&
    capabilities.canUseTranslationAsSource &&
    Boolean(fileActions.onUseTranslationAsSource);
  const showHide = isNativeFile && Boolean(fileActions.onSetFileHidden);
  const fileHidden = file.isFileHidden === true;
  const showOpenEditor = Boolean(fileActions.onViewStrings);
  const showTranslate = isNativeFile && Boolean(fileActions.onTranslateFile);
  const showTransfer =
    isNativeFile && Boolean(fileActions.onImportFile || fileActions.onDownloadFile);

  const groups = [
    showOpenEditor || showTranslate ? (
      <>
        {showOpenEditor ? (
          <FileMenuItem
            icon={<ListBulletsIcon />}
            hint={<FormattedMessage {...messages.openEditorHint} />}
            disabled={!capabilities.canOpenEditor}
            onSelect={() => fileActions.onViewStrings?.(file)}
          >
            <FormattedMessage {...messages.openEditor} />
          </FileMenuItem>
        ) : null}
        {showTranslate
          ? renderAiAction(
              <FileMenuItem
                icon={<TranslateIcon />}
                // oxlint-disable-next-line hyperlocalise/ai-button-cost -- It opens the dialog that shows the cost.
                hint={<UnicornIcon aria-hidden />}
                disabled={!capabilities.canTranslateWithAgent}
                reason={capabilities.translateDisabledTitle}
                onSelect={() => fileActions.onTranslateFile?.(file)}
              >
                <FormattedMessage {...messages.translateWithAgent} />
              </FileMenuItem>,
            )
          : null}
      </>
    ) : null,
    showTransfer ? (
      <>
        {fileActions.onImportFile ? (
          <FileMenuItem
            icon={<UploadSimpleIcon />}
            onSelect={() => fileActions.onImportFile?.(file)}
          >
            <FormattedMessage {...messages.importTranslations} />
          </FileMenuItem>
        ) : null}
        {fileActions.onDownloadFile ? (
          <FileMenuItem
            icon={<DownloadSimpleIcon />}
            onSelect={() => fileActions.onDownloadFile?.(file)}
          >
            <FormattedMessage {...messages.download} />
          </FileMenuItem>
        ) : null}
      </>
    ) : null,
    showSettings || showUseAsSource ? (
      <>
        {showSettings ? (
          <DropdownMenuSub>
            <DropdownMenuSubTrigger>
              <GearIcon />
              <FormattedMessage {...messages.fileSettings} />
            </DropdownMenuSubTrigger>
            <DropdownMenuSubContent {...TREE_MENU_ROOT}>
              {fileActions.onSegmentationSettings ? (
                <FileMenuItem
                  icon={<ScissorsIcon />}
                  disabled={!capabilities.canConfigureSegmentation}
                  onSelect={() => fileActions.onSegmentationSettings?.(file)}
                >
                  <FormattedMessage {...messages.segmentationSettings} />
                </FileMenuItem>
              ) : null}
              {fileActions.onMessageFormatSettings ? (
                <FileMenuItem
                  icon={<BracketsCurlyIcon />}
                  onSelect={() => fileActions.onMessageFormatSettings?.(file)}
                >
                  <FormattedMessage {...messages.messageFormatSettings} />
                </FileMenuItem>
              ) : null}
              {fileActions.onImportSettings ? (
                <FileMenuItem
                  icon={<FunnelSimpleIcon />}
                  disabled={!capabilities.canConfigureImportSettings}
                  onSelect={() => fileActions.onImportSettings?.(file)}
                >
                  <FormattedMessage {...messages.importSettings} />
                </FileMenuItem>
              ) : null}
            </DropdownMenuSubContent>
          </DropdownMenuSub>
        ) : null}
        {showUseAsSource ? (
          <FileMenuItem
            icon={<PaperPlaneRightIcon />}
            onSelect={() => fileActions.onUseTranslationAsSource?.(file)}
          >
            <FormattedMessage {...messages.useTranslationAsSource} />
          </FileMenuItem>
        ) : null}
      </>
    ) : null,
    showHide ? (
      <FileMenuItem
        icon={fileHidden ? <EyeIcon /> : <EyeSlashIcon />}
        onSelect={() => fileActions.onSetFileHidden?.(file, !fileHidden)}
      >
        <FormattedMessage {...(fileHidden ? messages.showFile : messages.hideFile)} />
      </FileMenuItem>
    ) : null,
    showMove || showDelete ? (
      <>
        {showMove ? (
          <FileMenuItem
            icon={<PencilSimpleIcon />}
            disabled={!capabilities.canMoveFile}
            reason={capabilities.moveDisabledTitle}
            onSelect={() => fileActions.onMoveFile?.(file)}
          >
            <FormattedMessage {...messages.moveFile} />
          </FileMenuItem>
        ) : null}
        {showDelete ? (
          <FileMenuItem
            icon={<TrashIcon />}
            destructive
            disabled={!capabilities.canDeleteFile}
            reason={capabilities.deleteDisabledTitle}
            onSelect={() => fileActions.onDeleteFile?.(file)}
          >
            <FormattedMessage {...messages.deleteFile} />
          </FileMenuItem>
        ) : null}
      </>
    ) : null,
  ].filter((group) => group !== null);

  return (
    <DropdownMenu
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) context.close({ restoreFocus: true });
      }}
      onOpenChangeComplete={(isOpen) => {
        if (!isOpen) onClosed?.();
      }}
    >
      <DropdownMenuContent
        {...TREE_MENU_ROOT}
        ref={menuRef}
        aria-label={intl.formatMessage(messages.menuLabel, {
          filename: file.filename || file.sourcePath,
        })}
        anchor={anchor}
        align={atPointer ? "start" : "end"}
        collisionPadding={8}
        fadeIn={!atPointer}
        // The tree focuses the file's row.
        finalFocus="none"
        minWidth="sm"
      >
        {groups.map((group, index) => (
          <Fragment key={index}>
            {index > 0 ? <DropdownMenuSeparator /> : null}
            {group}
          </Fragment>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
