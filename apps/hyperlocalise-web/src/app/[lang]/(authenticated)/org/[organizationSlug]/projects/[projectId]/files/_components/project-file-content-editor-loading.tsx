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
import { useQueryClient } from "@tanstack/react-query";
import { useSearchParams } from "next/navigation";
import { useMemo } from "react";

import type { ProjectFileRecord } from "@/api/routes/project/project.schema";
import { ContentEditorPageRoot } from "@/components/content-editor/page/content-editor-page-root";
import { createContentEditorLoadingWorkspaceState } from "@/components/content-editor/project-file/project-file-content-editor-mapper";
import { ContentEditorWorkspaceSkeleton } from "@/components/content-editor/workspace/content-editor-workspace";
import { supportsContentEditorAllFilesProvider } from "@/lib/projects/content-editor-all-files";
import {
  canOpenProjectFileContentEditor,
  parseProjectFileContentEditorSearchParams,
} from "@/lib/projects/project-file-content-editor-routing";

import { translationProjectQueryKey } from "../../_components/project-page-shell";
import { ContentEditorFileProgressSync } from "./content-editor-file-progress-sync";
import { findCachedProjectFiles, sortFilesByPath } from "./project-files-tree-panel";

const NO_LOCALES: readonly string[] = [];

/** The Files page, with the file, language and branch that the editor has open. */
export function buildFilesPageHref({
  organizationSlug,
  projectId,
  sourcePath,
  locale,
  branch,
}: {
  organizationSlug: string;
  projectId: string;
  sourcePath: string | null;
  locale: string | null;
  branch: string | null;
}) {
  const params = new URLSearchParams();
  if (sourcePath) params.set("sourcePath", sourcePath);
  if (locale) params.set("locale", locale);
  if (branch) params.set("branch", branch);
  const query = params.toString();
  return `/org/${organizationSlug}/projects/${encodeURIComponent(projectId)}/files${
    query ? `?${query}` : ""
  }`;
}

/** The editor while its project or file loads, with the files that are known already. */
export function ProjectFileContentEditorLoading({
  organizationSlug,
  projectId,
  sourcePath,
  allFiles,
  canUseAllFiles,
  targetLocale,
  targetLocales = NO_LOCALES,
  files,
  filesHref,
  branch,
}: {
  organizationSlug: string;
  projectId: string;
  sourcePath: string | null;
  allFiles: boolean;
  canUseAllFiles: boolean;
  targetLocale: string | null;
  targetLocales?: readonly string[];
  files: ProjectFileRecord[];
  filesHref: string;
  branch: string | null;
}) {
  return (
    <ContentEditorPageRoot
      initialState={createContentEditorLoadingWorkspaceState({
        sourcePath: sourcePath ?? "",
        sourceLocale: "",
        targetLocale: targetLocale ?? "",
      })}
      chrome={{
        files,
        selectedSourcePath: sourcePath,
        allFiles,
        canUseAllFiles,
        targetLocale: targetLocale ?? "",
        targetLocales: [...targetLocales],
        repositoryFullNames: [],
        selectedRepositoryFullName: null,
        activitySourcePath: sourcePath ?? "",
        organizationSlug,
        projectId,
        showFileSidebar: true,
      }}
      back={{ to: "files", href: filesHref }}
      actions={{
        onSelectFile: () => undefined,
        onSelectAllFiles: canUseAllFiles ? () => undefined : undefined,
        onLocaleChange: () => undefined,
        filesHref,
      }}
    >
      <ContentEditorFileProgressSync
        organizationSlug={organizationSlug}
        projectId={projectId}
        branch={branch}
      />
      <ContentEditorWorkspaceSkeleton />
    </ContentEditorPageRoot>
  );
}

/**
 * The editor in the moment after a click, before the server has answered: its frame, with the files
 * and languages that the page before it had loaded. Only for our own projects, not another TMS's.
 */
export function ProjectFileContentEditorEarly({
  organizationSlug,
  projectId,
}: {
  organizationSlug: string;
  projectId: string;
}) {
  const queryClient = useQueryClient();
  const searchParams = useSearchParams();
  const { sourcePath, allFiles, highlightLocale, branch } =
    parseProjectFileContentEditorSearchParams(Object.fromEntries(searchParams.entries()));
  const files = useMemo(
    () =>
      sortFilesByPath(
        findCachedProjectFiles(queryClient, organizationSlug, projectId, branch) ?? [],
      ).filter((file) => canOpenProjectFileContentEditor(file)),
    [branch, organizationSlug, projectId, queryClient],
  );
  const project = queryClient.getQueryData<{ targetLocales: readonly string[] }>(
    translationProjectQueryKey(organizationSlug, projectId),
  );

  return (
    <ProjectFileContentEditorLoading
      organizationSlug={organizationSlug}
      projectId={projectId}
      sourcePath={sourcePath}
      allFiles={allFiles}
      canUseAllFiles={supportsContentEditorAllFilesProvider(null)}
      targetLocale={highlightLocale}
      targetLocales={project?.targetLocales}
      files={files}
      branch={branch}
      filesHref={buildFilesPageHref({
        organizationSlug,
        projectId,
        sourcePath,
        locale: highlightLocale,
        branch,
      })}
    />
  );
}
