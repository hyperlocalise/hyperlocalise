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
  CaretDownIcon,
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
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { UnicornIcon } from "@/components/unicorn-icon/unicorn-icon";
import { FormattedMessage, useIntl } from "react-intl";

import type { ProjectFileRecord } from "@/api/routes/project/project.schema";
import type { ContextMenuOpenContext } from "@pierre/trees";
import { AiFeatureAction } from "@/components/billing/ai-feature-action";
import type { AiDisabledBy } from "@/lib/ai/ai-policy";
import { cn } from "@/lib/primitives/cn";
import { Box } from "@/components/ui/layout/box";
import { Text } from "@/components/ui/typography";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

import { projectFileTreeContextMenuMessages as messages } from "./project-file-tree-context-menu.messages";
import type { ProjectFileActionCapabilities } from "./use-project-file-actions";

export type ProjectFileTreeActionsConfig = {
  organizationSlug: string;
  projectId: string;
  highlightLocale: string | null;
  projectTargetLocales?: readonly string[] | null;
  sourceLocale?: string;
  nativeSourcePaths?: readonly string[];
  branch?: string | null;
  /** Opens the file in the Content Editor. Leave out where the editor is already open. */
  onViewStrings?: (file: ProjectFileRecord) => void;
  onTranslateFile?: (file: ProjectFileRecord) => void;
  /** The switch that has AI off for the project, which takes translating with AI off the menu. */
  aiDisabledBy?: AiDisabledBy | null;
  onImportFile?: (file: ProjectFileRecord) => void;
  onDownloadFile?: (file: ProjectFileRecord) => void;
  onSegmentationSettings?: (file: ProjectFileRecord) => void;
  onMessageFormatSettings?: (file: ProjectFileRecord) => void;
  onImportSettings?: (file: ProjectFileRecord) => void;
  onUseTranslationAsSource?: (file: ProjectFileRecord) => void;
  onMoveFile?: (file: ProjectFileRecord) => void;
  onDeleteFile?: (file: ProjectFileRecord) => void;
  /** Hides a native file from the editor's files panel for everyone, or brings it back. */
  onSetFileHidden?: (file: ProjectFileRecord, hidden: boolean) => void;
};

const MENU_WIDTH_PX = 240;
const MENU_VIEWPORT_GAP_PX = 8;
const MENU_OFFSET_PX = 4;
const MENU_ITEM_SELECTOR = '[role="menuitem"]:not([aria-disabled="true"])';

type AnchorRect = { top: number; right: number; bottom: number; left: number };

/**
 * Open dialogs on the next macrotask so the tree context menu (and any
 * scroll/focus ownership it holds) can fully unmount first. Otherwise the modal
 * would return focus to a menu item that no longer exists.
 */
/** Time for the tree to draw itself with its menu open. */
const TREE_REDRAW_MS = 50;

function runAfterMenuClose(action: () => void) {
  window.setTimeout(action, 0);
}

function resolveAnchorRect(context: ContextMenuOpenContext): AnchorRect | null {
  if (context.anchorRect) {
    return context.anchorRect;
  }
  const elementRect = context.anchorElement?.getBoundingClientRect();
  return elementRect
    ? {
        top: elementRect.top,
        right: elementRect.right,
        bottom: elementRect.bottom,
        left: elementRect.left,
      }
    : null;
}

/** Places the menu under its anchor, right-aligned, and flips it above when it would not fit. */
export function resolveMenuStyle(
  context: ContextMenuOpenContext,
  menuHeight: number,
  viewport: { width: number; height: number } = {
    width: window.innerWidth,
    height: window.innerHeight,
  },
): CSSProperties {
  const rect = resolveAnchorRect(context);
  if (!rect) {
    return {
      position: "fixed",
      top: MENU_VIEWPORT_GAP_PX,
      left: MENU_VIEWPORT_GAP_PX,
      zIndex: "var(--layer-popover)",
    };
  }

  const maxLeft = viewport.width - MENU_WIDTH_PX - MENU_VIEWPORT_GAP_PX;
  const left = Math.min(
    Math.max(MENU_VIEWPORT_GAP_PX, rect.right - MENU_WIDTH_PX),
    Math.max(MENU_VIEWPORT_GAP_PX, maxLeft),
  );
  const below = rect.bottom + MENU_OFFSET_PX;
  const fitsBelow = below + menuHeight <= viewport.height - MENU_VIEWPORT_GAP_PX;
  const above = rect.top - menuHeight - MENU_OFFSET_PX;
  const top = fitsBelow || above < MENU_VIEWPORT_GAP_PX ? below : above;

  return {
    position: "fixed",
    top: Math.max(MENU_VIEWPORT_GAP_PX, top),
    left,
    zIndex: "var(--layer-popover)",
    maxHeight: viewport.height - MENU_VIEWPORT_GAP_PX * 2,
  };
}

const menuItemClassName =
  "flex w-full cursor-default items-center gap-2.5 rounded-xl px-3 py-2 text-start text-sm outline-none select-none hover:bg-accent hover:text-accent-foreground focus-visible:bg-accent focus-visible:text-accent-foreground aria-disabled:opacity-50 aria-disabled:hover:bg-transparent aria-disabled:hover:text-inherit [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0";

function MenuItem({
  icon,
  children,
  hint,
  disabled = false,
  title,
  destructive = false,
  emphasized = false,
  onSelect,
}: {
  icon: ReactNode;
  children: ReactNode;
  hint?: ReactNode;
  disabled?: boolean;
  title?: string;
  destructive?: boolean;
  emphasized?: boolean;
  onSelect: () => void;
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <button
            type="button"
            role="menuitem"
            // aria-disabled instead of disabled keeps the row hoverable, so its title explains why.
            aria-disabled={disabled || undefined}
            tabIndex={-1}
            className={cn(
              menuItemClassName,
              emphasized && "font-medium",
              destructive &&
                "text-destructive hover:bg-destructive-muted hover:text-destructive focus-visible:bg-destructive-muted focus-visible:text-destructive",
            )}
            onClick={() => {
              if (!disabled) {
                onSelect();
              }
            }}
          />
        }
      >
        {icon}
        <Text tagName="span" minWidth="0" flexSize="grow" lineClamp={1} size="inherit">
          {children}
        </Text>
        {hint ? (
          <Text tagName="span" size="xsmall" weight="regular" tone="subtle">
            {hint}
          </Text>
        ) : null}
      </TooltipTrigger>
      <TooltipContent>{title}</TooltipContent>
    </Tooltip>
  );
}

function MenuSeparator() {
  return <div role="separator" className="-mx-1 my-1 h-px shrink-0 bg-border" />;
}

function moveMenuFocus(menu: HTMLElement, key: string) {
  const items = Array.from(menu.querySelectorAll<HTMLElement>(MENU_ITEM_SELECTOR));
  if (items.length === 0) {
    return false;
  }
  const currentIndex = items.indexOf(document.activeElement as HTMLElement);
  const nextIndex = {
    ArrowDown: currentIndex < 0 ? 0 : (currentIndex + 1) % items.length,
    ArrowUp: currentIndex < 0 ? items.length - 1 : (currentIndex - 1 + items.length) % items.length,
    Home: 0,
    End: items.length - 1,
  }[key];
  if (nextIndex === undefined) {
    return false;
  }
  items[nextIndex]?.focus();
  return true;
}

export function ProjectFileTreeContextMenu({
  file,
  context,
  fileActions,
  capabilities,
}: {
  file: ProjectFileRecord;
  context: ContextMenuOpenContext;
  fileActions: ProjectFileTreeActionsConfig;
  capabilities: ProjectFileActionCapabilities;
}) {
  const intl = useIntl();
  const menuRef = useRef<HTMLDivElement>(null);
  const [mounted, setMounted] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [menuStyle, setMenuStyle] = useState<CSSProperties>({
    position: "fixed",
    top: 0,
    left: 0,
    zIndex: "var(--layer-popover)",
    visibility: "hidden",
  });

  useEffect(() => {
    setMounted(true);
  }, []);

  // Measure after render, so placement uses the menu's real height (it grows with File settings).
  useLayoutEffect(() => {
    if (!mounted || !menuRef.current) {
      return;
    }
    setMenuStyle(resolveMenuStyle(context, menuRef.current.offsetHeight));
  }, [context, mounted, settingsOpen]);

  useEffect(() => {
    if (!mounted) {
      return;
    }
    // Focus the menu itself, so arrow keys work without highlighting a row for pointer users.
    const focusMenu = () => {
      if (menuRef.current && !menuRef.current.contains(document.activeElement)) {
        menuRef.current.focus({ preventScroll: true });
      }
    };
    focusMenu();
    // The tree focuses its row again when it draws the open menu, which leaves a person who opened
    // the menu with the keyboard outside it.
    const timer = window.setTimeout(focusMenu, TREE_REDRAW_MS);
    return () => window.clearTimeout(timer);
  }, [mounted]);

  const closeMenu = () => {
    context.close({ restoreFocus: false });
  };

  const closeThen = (action: (() => void) | undefined) => () => {
    // Back to the file's row first: the dialog that opens next returns focus there when it closes.
    context.close({ restoreFocus: true });
    runAfterMenuClose(() => {
      action?.();
    });
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (menuRef.current && moveMenuFocus(menuRef.current, event.key)) {
      event.preventDefault();
      event.stopPropagation();
    }
  };

  const showSettings =
    capabilities.isNativeFile &&
    Boolean(
      fileActions.onSegmentationSettings ||
      fileActions.onMessageFormatSettings ||
      fileActions.onImportSettings,
    );
  const showDelete = capabilities.showDeleteFile && Boolean(fileActions.onDeleteFile);
  const showMove = capabilities.showDeleteFile && Boolean(fileActions.onMoveFile);
  const showUseAsSource =
    capabilities.canUseTranslationAsSource && Boolean(fileActions.onUseTranslationAsSource);
  const showHide = capabilities.isNativeFile && Boolean(fileActions.onSetFileHidden);
  const fileHidden = file.isFileHidden === true;
  const showOpenEditor = Boolean(fileActions.onViewStrings);
  const showTranslate = Boolean(fileActions.onTranslateFile);
  const showTransfer = Boolean(fileActions.onImportFile || fileActions.onDownloadFile);

  const menu = (
    <div
      ref={menuRef}
      role="menu"
      tabIndex={-1}
      aria-label={intl.formatMessage(messages.menuLabel, {
        filename: file.filename || file.sourcePath,
      })}
      className="flex flex-col overflow-y-auto rounded-2xl bg-popover p-1 text-popover-foreground shadow-floating ring-1 ring-border outline-none"
      data-file-tree-context-menu-root="true"
      style={{ ...menuStyle, width: MENU_WIDTH_PX }}
      onKeyDown={handleKeyDown}
    >
      {showOpenEditor ? (
        <MenuItem
          icon={<ListBulletsIcon />}
          emphasized
          hint={<FormattedMessage {...messages.openEditorHint} />}
          disabled={!capabilities.canOpenCat || !capabilities.contentEditorHref}
          onSelect={() => {
            closeMenu();
            fileActions.onViewStrings?.(file);
          }}
        >
          <FormattedMessage {...messages.openEditor} />
        </MenuItem>
      ) : null}
      {capabilities.isNativeFile && showTranslate ? (
        <AiFeatureAction
          organizationSlug={fileActions.organizationSlug}
          projectAiDisabledBy={fileActions.aiDisabledBy}
          variant="ghost"
          size="sm"
          className="w-full justify-start rounded-xl"
        >
          <MenuItem
            icon={<TranslateIcon />}
            hint={<UnicornIcon aria-hidden />}
            disabled={!capabilities.canTranslateWithAgent}
            title={capabilities.translateDisabledTitle}
            onSelect={closeThen(() => fileActions.onTranslateFile?.(file))}
          >
            <FormattedMessage {...messages.translateWithAgent} />
          </MenuItem>
        </AiFeatureAction>
      ) : null}
      {capabilities.isNativeFile ? (
        <>
          {showTransfer && (showOpenEditor || showTranslate) ? <MenuSeparator /> : null}
          {fileActions.onImportFile ? (
            <MenuItem
              icon={<UploadSimpleIcon />}
              onSelect={closeThen(() => fileActions.onImportFile?.(file))}
            >
              <FormattedMessage {...messages.importTranslations} />
            </MenuItem>
          ) : null}
          {fileActions.onDownloadFile ? (
            <MenuItem
              icon={<DownloadSimpleIcon />}
              onSelect={closeThen(() => fileActions.onDownloadFile?.(file))}
            >
              <FormattedMessage {...messages.download} />
            </MenuItem>
          ) : null}
          {showSettings || showUseAsSource ? <MenuSeparator /> : null}
          {showSettings ? (
            <>
              <button
                type="button"
                role="menuitem"
                tabIndex={-1}
                aria-expanded={settingsOpen}
                aria-haspopup="true"
                className={menuItemClassName}
                onClick={() => setSettingsOpen((open) => !open)}
                onKeyDown={(event) => {
                  if (event.key === "ArrowRight" && !settingsOpen) {
                    event.preventDefault();
                    setSettingsOpen(true);
                  } else if (event.key === "ArrowLeft" && settingsOpen) {
                    event.preventDefault();
                    setSettingsOpen(false);
                  }
                }}
              >
                <GearIcon />
                <Text tagName="span" minWidth="0" flexSize="grow" lineClamp={1} size="inherit">
                  <FormattedMessage {...messages.fileSettings} />
                </Text>
                <CaretDownIcon
                  className={cn(
                    "text-muted-foreground transition-transform",
                    !settingsOpen && "-rotate-90 rtl:rotate-90",
                  )}
                />
              </button>
              {settingsOpen ? (
                <Box role="group" display="flex" flexDirection="column" paddingStart="2u">
                  <MenuItem
                    icon={<ScissorsIcon />}
                    disabled={!capabilities.canConfigureSegmentation}
                    onSelect={closeThen(() => fileActions.onSegmentationSettings?.(file))}
                  >
                    <FormattedMessage {...messages.segmentationSettings} />
                  </MenuItem>
                  <MenuItem
                    icon={<BracketsCurlyIcon />}
                    onSelect={closeThen(() => fileActions.onMessageFormatSettings?.(file))}
                  >
                    <FormattedMessage {...messages.messageFormatSettings} />
                  </MenuItem>
                  <MenuItem
                    icon={<FunnelSimpleIcon />}
                    disabled={!capabilities.canConfigureImportSettings}
                    onSelect={closeThen(() => fileActions.onImportSettings?.(file))}
                  >
                    <FormattedMessage {...messages.importSettings} />
                  </MenuItem>
                </Box>
              ) : null}
            </>
          ) : null}
          {showUseAsSource ? (
            <MenuItem
              icon={<PaperPlaneRightIcon />}
              onSelect={closeThen(() => fileActions.onUseTranslationAsSource?.(file))}
            >
              <FormattedMessage {...messages.useTranslationAsSource} />
            </MenuItem>
          ) : null}
        </>
      ) : null}
      {showHide ? (
        <>
          {showOpenEditor || showTranslate || showTransfer ? <MenuSeparator /> : null}
          <MenuItem
            icon={fileHidden ? <EyeIcon /> : <EyeSlashIcon />}
            onSelect={closeThen(() => fileActions.onSetFileHidden?.(file, !fileHidden))}
          >
            <FormattedMessage {...(fileHidden ? messages.showFile : messages.hideFile)} />
          </MenuItem>
        </>
      ) : null}
      {showMove || showDelete ? <MenuSeparator /> : null}
      {showMove ? (
        <MenuItem
          icon={<PencilSimpleIcon />}
          disabled={!capabilities.canMoveFile}
          title={capabilities.moveDisabledTitle}
          onSelect={closeThen(() => fileActions.onMoveFile?.(file))}
        >
          <FormattedMessage {...messages.moveFile} />
        </MenuItem>
      ) : null}
      {showDelete ? (
        <>
          <MenuItem
            icon={<TrashIcon />}
            destructive
            disabled={!capabilities.canDeleteFile}
            title={capabilities.deleteDisabledTitle}
            onSelect={closeThen(() => fileActions.onDeleteFile?.(file))}
          >
            <FormattedMessage {...messages.deleteFile} />
          </MenuItem>
        </>
      ) : null}
    </div>
  );

  if (!mounted) {
    return null;
  }

  return createPortal(menu, document.body);
}
