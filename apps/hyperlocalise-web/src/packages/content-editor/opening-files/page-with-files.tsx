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
import { Fragment, useSyncExternalStore, type ReactNode } from "react";
import { useDefaultLayout, type LayoutStorage } from "react-resizable-panels";
import { useIntl } from "react-intl";

import { Box } from "@/components/ui/layout/box";
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from "@/components/ui/resizable";
import {
  readBrowserLocalStorageItem,
  writeBrowserLocalStorageItem,
} from "@/lib/primitives/browser-local-storage/browser-local-storage";

import { pageWithFilesMessages } from "./files-sidebar.messages";
import {
  CAT_PANEL_COLLAPSED_SIZE,
  useContentEditorCollapsiblePanel,
} from "./use-collapsible-panel";

export const CAT_FILES_LAYOUT_ID = "content-editor-page-files";

const FILES_PANEL_IDS = ["files", "workspace"] as const;
const FILES_DEFAULT_SIZE = "17.5rem";
const FILES_MIN_SIZE = "14rem";
const FILES_MAX_SIZE = "30rem";
const WORKSPACE_MIN_SIZE = "28rem";
/** Complement of the compact workspace breakpoint in `content-editor-workspace.tsx`. */
const FILES_SIDEBAR_QUERY = "(min-width: 1024px)";

function subscribeFilesSidebarAvailable(onStoreChange: () => void) {
  const mediaQuery = window.matchMedia(FILES_SIDEBAR_QUERY);
  mediaQuery.addEventListener("change", onStoreChange);
  return () => mediaQuery.removeEventListener("change", onStoreChange);
}

function getFilesSidebarAvailable() {
  return window.matchMedia(FILES_SIDEBAR_QUERY).matches;
}

/** Desktop-first so hydration does not start the pane collapsed. */
function getFilesSidebarAvailableServerSnapshot() {
  return true;
}

/**
 * The file tree is only offered from the `lg` breakpoint up; narrower viewports
 * reach files through the header picker instead.
 */
function useFilesSidebarAvailable() {
  return useSyncExternalStore(
    subscribeFilesSidebarAvailable,
    getFilesSidebarAvailable,
    getFilesSidebarAvailableServerSnapshot,
  );
}

const BROWSER_LAYOUT_STORAGE: LayoutStorage = {
  getItem: readBrowserLocalStorageItem,
  setItem: writeBrowserLocalStorageItem,
};

const EMPTY_LAYOUT_STORAGE: LayoutStorage = {
  getItem: () => null,
  setItem: () => undefined,
};

function subscribeLayoutStorage() {
  return () => undefined;
}

/**
 * Where the files panel's width is kept. The server has no `localStorage`, and hydration has to
 * match what the server rendered, so both start with nothing saved. The files panel only mounts
 * after hydration, so it still opens at its saved width.
 */
function useFilesLayoutStorage() {
  return useSyncExternalStore(
    subscribeLayoutStorage,
    () => BROWSER_LAYOUT_STORAGE,
    () => EMPTY_LAYOUT_STORAGE,
  );
}

export function ContentEditorPageBody({
  sidebar,
  sidebarCollapsed = false,
  onSidebarCollapsedChange,
  children,
}: {
  sidebar?: ReactNode;
  sidebarCollapsed?: boolean;
  onSidebarCollapsedChange?: (collapsed: boolean) => void;
  children: ReactNode;
}) {
  const intl = useIntl();
  const isSidebarAvailable = useFilesSidebarAvailable();
  const layoutStorage = useFilesLayoutStorage();
  const { defaultLayout, onLayoutChanged } = useDefaultLayout({
    id: CAT_FILES_LAYOUT_ID,
    panelIds: [...FILES_PANEL_IDS],
    onlySaveAfterUserInteractions: true,
    storage: layoutStorage,
  });
  const hasSidebar = Boolean(sidebar);
  // Narrow viewports pin the pane shut without overwriting the saved preference.
  const isCollapsed = !isSidebarAvailable || sidebarCollapsed;
  const filesPanel = useContentEditorCollapsiblePanel({
    collapsed: hasSidebar ? isCollapsed : undefined,
    onCollapsedChange: isSidebarAvailable ? onSidebarCollapsedChange : undefined,
  });

  return (
    <ResizablePanelGroup
      id={CAT_FILES_LAYOUT_ID}
      orientation="horizontal"
      defaultLayout={defaultLayout}
      onLayoutChanged={onLayoutChanged}
    >
      {/* Keyed so rendering the sidebar never remounts the workspace subtree. */}
      {hasSidebar ? (
        <Fragment key="files">
          <ResizablePanel
            id="files"
            defaultSize={FILES_DEFAULT_SIZE}
            minSize={FILES_MIN_SIZE}
            maxSize={FILES_MAX_SIZE}
            collapsible
            collapsedSize={CAT_PANEL_COLLAPSED_SIZE}
            panelRef={filesPanel.panelRef}
            onResize={filesPanel.onResize}
          >
            <Box
              display="flex"
              height="full"
              minHeight="0"
              minWidth="0"
              flexDirection="column"
              overflow="hidden"
              inert={isCollapsed}
            >
              {sidebar}
            </Box>
          </ResizablePanel>
          <ResizableHandle
            withHandle
            hideBelow="large"
            aria-label={intl.formatMessage(pageWithFilesMessages.resizeFilesPanel)}
          />
        </Fragment>
      ) : null}
      <ResizablePanel
        key="workspace"
        id="workspace"
        minSize={isSidebarAvailable && hasSidebar ? WORKSPACE_MIN_SIZE : undefined}
      >
        <div className="flex h-full min-h-0 min-w-0 flex-col overflow-hidden px-3 py-2 sm:px-4 lg:px-6 lg:ps-2">
          {children}
        </div>
      </ResizablePanel>
    </ResizablePanelGroup>
  );
}
