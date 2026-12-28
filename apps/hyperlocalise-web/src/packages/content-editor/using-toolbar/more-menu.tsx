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
  CopyIcon,
  DotsThreeIcon,
  DownloadSimpleIcon,
  KeyboardIcon,
  MagnifyingGlassIcon,
  UploadSimpleIcon,
} from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { shortcutStore } from "@/components/ui/shortcuts/shortcut-store";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useIsMac } from "@/hooks/use-is-mac";
import { getCatShortcutLabel } from "@/packages/content-editor/using-shortcuts/keyboard-shortcuts";
import { ContentEditorShortcutHint } from "@/packages/content-editor/using-shortcuts/shortcut-hints";

import { contentEditorOverflowMenuMessages as messages } from "./more-menu.messages";

/** What people do with the whole list now and then. An item without a callback isn't there. */
export function ContentEditorMoreMenu({
  onFindReplace,
  onExport,
  isExporting = false,
  onCopyTranslation,
  isCopyingTranslation = false,
  onImport,
  isImporting = false,
  onShowActivity,
}: {
  onFindReplace?: () => void;
  onExport?: () => void;
  isExporting?: boolean;
  onCopyTranslation?: () => void;
  isCopyingTranslation?: boolean;
  onImport?: () => void;
  isImporting?: boolean;
  onShowActivity?: () => void;
}) {
  const intl = useIntl();
  const isMac = useIsMac();
  return (
    <DropdownMenu>
      <Tooltip>
        <TooltipTrigger
          render={
            <DropdownMenuTrigger
              render={
                <Button
                  type="button"
                  variant="quiet"
                  size="icon-sm"
                  shape="pill"
                  aria-label={intl.formatMessage(messages.triggerAria)}
                />
              }
            />
          }
        >
          <DotsThreeIcon weight="bold" aria-hidden />
          <ContentEditorShortcutHint shortcut="openShortcuts" placement="below" />
        </TooltipTrigger>
        <TooltipContent side="bottom">{intl.formatMessage(messages.triggerAria)}</TooltipContent>
      </Tooltip>
      <DropdownMenuContent align="end" width="sm">
        {onFindReplace || onExport || onCopyTranslation || onImport || onShowActivity ? (
          <>
            <DropdownMenuGroup>
              {onFindReplace ? (
                <DropdownMenuItem onClick={onFindReplace}>
                  <MagnifyingGlassIcon className="size-4" aria-hidden />
                  <FormattedMessage {...messages.findReplace} />
                  <DropdownMenuShortcut>
                    {getCatShortcutLabel(isMac, "findReplace")}
                  </DropdownMenuShortcut>
                </DropdownMenuItem>
              ) : null}
              {onExport ? (
                <DropdownMenuItem disabled={isExporting} onClick={onExport}>
                  <DownloadSimpleIcon className="size-4" aria-hidden />
                  <FormattedMessage {...messages.downloadFilteredView} />
                </DropdownMenuItem>
              ) : null}
              {onCopyTranslation ? (
                <DropdownMenuItem disabled={isCopyingTranslation} onClick={onCopyTranslation}>
                  <CopyIcon className="size-4" aria-hidden />
                  <FormattedMessage {...messages.copyTranslation} />
                </DropdownMenuItem>
              ) : null}
              {onImport ? (
                <DropdownMenuItem disabled={isImporting} onClick={onImport}>
                  <UploadSimpleIcon className="size-4" aria-hidden />
                  <FormattedMessage {...messages.importBilingualFile} />
                </DropdownMenuItem>
              ) : null}
              {onShowActivity ? (
                <DropdownMenuItem onClick={onShowActivity}>
                  <ClockCounterClockwiseIcon className="size-4" aria-hidden />
                  <FormattedMessage {...messages.fileActivity} />
                </DropdownMenuItem>
              ) : null}
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
          </>
        ) : null}
        <DropdownMenuGroup>
          <DropdownMenuItem onClick={() => shortcutStore.setHelpOpen(true)}>
            <KeyboardIcon className="size-4" aria-hidden />
            <FormattedMessage {...messages.keyboardShortcuts} />
            <DropdownMenuShortcut>
              {getCatShortcutLabel(isMac, "openShortcuts")}
            </DropdownMenuShortcut>
          </DropdownMenuItem>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
