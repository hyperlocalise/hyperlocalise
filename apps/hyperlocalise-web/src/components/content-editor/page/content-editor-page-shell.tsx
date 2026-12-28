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
import { PageHeaderTitle } from "@/components/ui/page-header";
import { useLayoutEffect, useState, type ReactNode } from "react";
import { observer } from "mobx-react-lite";
import { FormattedMessage } from "react-intl";

import { ContentEditorPageBody } from "@/packages/content-editor/opening-files/page-with-files";
import { ContentEditorPanelErrorBoundary } from "@/components/content-editor/workspace/content-editor-panel-error-boundary";
import { useContentEditorWorkspace } from "@/components/content-editor/workspace/content-editor-workspace-context";
import { useContentEditorChromeHotkeys } from "@/components/content-editor/workspace/use-content-editor-chrome-hotkeys";
import { CONTENT_EDITOR_FILES_LAYOUT } from "@/packages/content-editor/arranging-panels/fixed-layouts";
import { ContentEditorLayoutPane } from "@/components/content-editor/workspace/views/content-editor-view-outlet";
import { cn } from "@/lib/primitives/cn";

import { ContentEditorPageHeader, type ContentEditorPageBack } from "./content-editor-page-header";
import { contentEditorPageHeaderMessages as messages } from "./content-editor-page-header.messages";

export type ContentEditorPageActions = {
  onSelectFile: (sourcePath: string) => void;
  onSelectAllFiles?: () => void;
  /** The project's Files page, on the same branch, for the menu of the files panel. */
  filesHref?: string;
  onLocaleChange: (locale: string) => void;
  onRepositoryChange?: (repositoryFullName: string, destinationSourcePath?: string) => void;
  /** Hides a native file from the files panel for everyone, or brings it back. Managers only.
   * Says whether it worked. */
  onSetFileHidden?: (sourcePath: string, hidden: boolean) => Promise<boolean>;
};

export const ContentEditorPageShell = observer(function ContentEditorPageShell({
  back,
  actions,
  headerTrailing,
  banners,
  className,
  children,
}: {
  back?: ContentEditorPageBack;
  actions: ContentEditorPageActions;
  headerTrailing?: ReactNode;
  banners?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  const workspace = useContentEditorWorkspace();
  const page = workspace.page;
  const ui = workspace.ui;
  useContentEditorChromeHotkeys({ workspace, hasFilesPanel: page.showFileSidebar });
  // The files view reads the page's actions from the store; it mounts in this same pass.
  useState(() => workspace.viewInputs.setPageActions(actions));
  useLayoutEffect(() => {
    workspace.viewInputs.setPageActions(actions);
  }, [workspace, actions]);

  return (
    <main
      className={cn(
        "-mx-4 -my-4 flex h-[var(--app-shell-content-height)] min-h-0 flex-col overflow-hidden bg-background sm:-mx-6 lg:-mx-8",
        // At a zoom of 200% the headers fill the window: the page scrolls, so the text keeps room.
        "max-lg:min-h-136",
        className,
      )}
    >
      <PageHeaderTitle visibility="shell">
        {page.allFiles || !page.selectedSourcePath ? (
          <FormattedMessage {...messages.filesTitle} />
        ) : (
          page.selectedSourcePath
        )}
      </PageHeaderTitle>
      <ContentEditorPageHeader back={back} actions={actions} headerTrailing={headerTrailing} />
      {banners}

      <ContentEditorPageBody
        sidebarCollapsed={ui.filesPanelCollapsed}
        onSidebarCollapsedChange={(collapsed) => ui.setFilesPanelCollapsed(collapsed)}
        sidebar={
          // While the dockable workspace is on screen, the files panel is its left sidebar.
          page.showFileSidebar && !workspace.layout.hostMounted ? (
            <ContentEditorLayoutPane views={CONTENT_EDITOR_FILES_LAYOUT.panes.files} />
          ) : undefined
        }
      >
        <ContentEditorPanelErrorBoundary
          scope="workspace"
          resetKeys={[page.selectedSourcePath, page.allFiles, page.targetLocale]}
        >
          {children}
        </ContentEditorPanelErrorBoundary>
      </ContentEditorPageBody>
    </main>
  );
});
