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
import { observer } from "mobx-react-lite";
import { useIntl } from "react-intl";

import { Box } from "@/components/ui/layout/box";
import { SelectionResultNotice, useSelectionResult } from "@/components/ui/selection-result";
import { ContentEditorFilesSidebar } from "@/packages/content-editor/opening-files/files-sidebar";
import { contentEditorFilesSidebarMessages } from "@/packages/content-editor/opening-files/files-sidebar.messages";
import {
  hasHiddenContentEditorFiles,
  resolveVisibleContentEditorFiles,
} from "@/packages/content-editor/opening-files/visible-files";

import { ContentEditorPanelErrorBoundary } from "../../content-editor-panel-error-boundary";
import { useContentEditorWorkspace } from "../../content-editor-workspace-context";
import { getContentEditorView } from "@/packages/content-editor/arranging-panels/panels";
import { ContentEditorViewUnavailable } from "@/packages/content-editor/arranging-panels/panel-unavailable";

/** The project's files, for switching which file is open. */
const ContentEditorFilesView = observer(function ContentEditorFilesView() {
  const workspace = useContentEditorWorkspace();
  const { page, ui } = workspace;
  const actions = workspace.viewInputs.pageActions;
  const intl = useIntl();
  const result = useSelectionResult();
  // Pages without a file list (a single task's strings) keep the panel's place in the layout.
  if (!page.showFileSidebar) {
    return <ContentEditorViewUnavailable view={getContentEditorView("files")} />;
  }
  if (!actions) {
    return null;
  }

  return (
    <ContentEditorPanelErrorBoundary scope="files" resetKeys={[page.files]}>
      <ContentEditorFilesSidebar
        files={resolveVisibleContentEditorFiles(
          page.files,
          ui.hiddenFilesHidden,
          page.allFiles ? null : page.selectedSourcePath,
        )}
        selectedSourcePath={page.selectedSourcePath}
        selectionRevision={workspace.unsavedNavigationDismissals}
        collapsedFoldersScope={
          page.organizationSlug && page.projectId
            ? `${page.organizationSlug}:${page.projectId}`
            : undefined
        }
        onSelectFile={actions.onSelectFile}
        fileActions={
          actions.onSetFileHidden
            ? {
                onSetFileHidden: async (file, hidden) => {
                  result.clear();
                  if (!(await actions.onSetFileHidden?.(file.sourcePath, hidden))) return;
                  const filename = file.sourcePath.split("/").pop() || file.sourcePath;
                  result.show({
                    title: intl.formatMessage(
                      hidden
                        ? contentEditorFilesSidebarMessages.fileHidden
                        : contentEditorFilesSidebarMessages.fileUnhidden,
                      { filename },
                    ),
                  });
                },
              }
            : undefined
        }
        allFilesSelected={page.allFiles}
        onSelectAllFiles={page.canUseAllFiles ? actions.onSelectAllFiles : undefined}
        repositoryFullNames={page.repositoryFullNames}
        selectedRepositoryFullName={page.selectedRepositoryFullName}
        onRepositoryChange={actions.onRepositoryChange}
        fileProgress={page.fileProgress}
        hiddenFilesHidden={ui.hiddenFilesHidden}
        onHiddenFilesHiddenChange={
          hasHiddenContentEditorFiles(page.files)
            ? (hidden) => ui.setHiddenFilesHidden(hidden)
            : undefined
        }
        footer={
          result.shown ? (
            <Box paddingX="1.5u" paddingY="1u">
              <SelectionResultNotice result={result.shown} onDismiss={result.clear} />
            </Box>
          ) : null
        }
      />
    </ContentEditorPanelErrorBoundary>
  );
});

export default ContentEditorFilesView;
