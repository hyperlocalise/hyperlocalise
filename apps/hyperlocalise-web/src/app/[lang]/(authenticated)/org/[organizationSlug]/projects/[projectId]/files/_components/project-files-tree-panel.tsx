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
  fetchProjectFileProgress,
  projectFileProgressQueryKey,
} from "@/lib/projects/project-file-progress";
import type { ComponentProps, ReactNode } from "react";
import { useEffect, useMemo, useState } from "react";
import type { QueryClient } from "@tanstack/react-query";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useIntl } from "react-intl";

import type { ProjectFileRecord } from "@/api/routes/project/project.schema";
import { buildProjectPath } from "@/components/app-shell/navigation-config";
import { filesListIn } from "@/packages/files/browsing-files/files-list-mark";
import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { apiClient } from "@/lib/api-client-instance";
import { readApiResponseError } from "@/lib/api-error";
import type { GoSvcClient } from "@/lib/go-svc/go-svc-client";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { loadingError } from "@/lib/loading-error";
import { useLoadingRows } from "@/lib/primitives/last-visit/use-last-visit";
import { Rows } from "@/components/ui/layout/rows";
import { livePollInterval, useProjectStatusChanges } from "@/lib/harmonia/use-project-status";
import { parseProviderProjectId } from "@/lib/providers/jobs/tms-provider-resource-id";
import { getProjectWorkspaceCapabilities } from "@/lib/projects/workspace-resource-capabilities";
import {
  isSourceFileIngestInProgress,
  sourceFileIngestPollIntervalMs,
} from "@/lib/projects/files/source-file-ingest-state";

import { ProjectFilesErrorBoundary } from "./project-files-error-boundary";
import type { FileActions } from "@/packages/files/browsing-files/file-actions";
import { ProjectFilesHeader } from "@/packages/files/browsing-files/project-files-header";
import { ProjectFilesList } from "@/packages/files/browsing-files/project-files-list";
import { ProjectFilesTableLoading } from "@/packages/files/browsing-files/project-files-table";
import { addUpFilesWork } from "@/packages/files/browsing-files/files-work";
import { projectFilesTreePanelMessages as messages } from "./project-files-tree-panel.messages";
import { keepOneFilePerPath } from "@/packages/files/browsing-files/files-by-path";
import {
  fetchTranslationAsSourceReceipts,
  fetchTranslationAsSourceSends,
  showsTranslationSourceMarks,
  translationAsSourceReceiptsQueryKey,
  translationAsSourceSendsQueryKey,
} from "./translation-as-source-sent-mark";

const hasImportInProgress = (files: readonly ProjectFileRecord[] | undefined) =>
  files?.some((file) => isSourceFileIngestInProgress(file.ingestState)) ?? false;

export const PROJECT_FILES_PAGE_SIZE = 500;
export const PROJECT_FILES_MAX_LIMIT = 1_000;

export function projectFilesQueryKey(
  organizationSlug: string,
  projectId: string,
  limit?: number,
  branch?: string | null,
) {
  const branchKey = branch?.trim() ? branch.trim() : null;
  if (limit === undefined) {
    return branchKey
      ? (["project-files", organizationSlug, projectId, branchKey] as const)
      : (["project-files", organizationSlug, projectId] as const);
  }

  return branchKey
    ? (["project-files", organizationSlug, projectId, branchKey, limit] as const)
    : (["project-files", organizationSlug, projectId, limit] as const);
}

export function findCachedProjectFiles(
  queryClient: QueryClient,
  organizationSlug: string,
  projectId: string,
  branch?: string | null,
): ProjectFileRecord[] | undefined {
  const branchKey = branch?.trim() || null;
  const prefix = ["project-files", organizationSlug, projectId] as const;
  let best: ProjectFileRecord[] | undefined;

  for (const [key, data] of queryClient.getQueriesData<ProjectFileRecord[]>({ queryKey: prefix })) {
    // After the project comes the branch, except for the default one, and then how many files.
    const [cachedBranch] = key.slice(prefix.length);
    // Never the list of another branch.
    if ((typeof cachedBranch === "string" ? cachedBranch : null) !== branchKey) continue;
    if (data?.length && data.length > (best?.length ?? 0)) best = data;
  }

  return best;
}

export async function fetchProjectFiles(
  goSvcClient: GoSvcClient,
  organizationSlug: string,
  projectId: string,
  limit: number = PROJECT_FILES_PAGE_SIZE,
  branch?: string | null,
  loadFailedMessage = "Couldn't load project files",
) {
  const trimmedBranch = branch?.trim();
  if (parseProviderProjectId(projectId)) {
    const params = new URLSearchParams({ limit: String(limit) });
    if (trimmedBranch) {
      params.set("branch", trimmedBranch);
    }

    const response = await fetch(`${apiPath(organizationSlug, projectId)}?${params.toString()}`, {
      method: "GET",
    });

    if (!response.ok) {
      throw await readApiResponseError(response, loadFailedMessage);
    }

    const body = (await response.json()) as { files: ProjectFileRecord[] };
    return body.files;
  }

  try {
    const body = await goSvcClient.project.files(organizationSlug, projectId, {
      limit,
      ...(trimmedBranch ? { branch: trimmedBranch } : {}),
    });
    return body.files as ProjectFileRecord[];
  } catch (error) {
    throw new Error(goSvcErrorMessage(error, loadFailedMessage), { cause: error });
  }
}

export function projectHiddenFilesQueryKey(organizationSlug: string, projectId: string) {
  return ["project-hidden-files", organizationSlug, projectId] as const;
}

/** Provider file ids whose strings are all hidden. Native files already carry `isHidden`. */
export async function fetchProjectHiddenFileIds(
  organizationSlug: string,
  projectId: string,
): Promise<Set<string>> {
  const response = await apiClient.api.orgs[":organizationSlug"].projects[":projectId"][
    "hidden-files"
  ].$get({
    param: { organizationSlug, projectId },
  });
  if (!response.ok) {
    throw await readApiResponseError(response, "Couldn't load hidden files");
  }
  const body = await response.json();
  return new Set("files" in body ? body.files.map((file) => file.externalResourceId) : []);
}

/** Flags provider files listed in `hiddenFileIds` as hidden. */
export function markHiddenProjectFiles(
  files: ProjectFileRecord[],
  hiddenFileIds: ReadonlySet<string> | undefined,
): ProjectFileRecord[] {
  if (!hiddenFileIds?.size) {
    return files;
  }
  return files.map((file) => {
    const externalResourceId = file.provider?.externalResourceId;
    return externalResourceId && hiddenFileIds.has(externalResourceId)
      ? { ...file, isHidden: true }
      : file;
  });
}

function apiPath(organizationSlug: string, projectId: string) {
  return `/api/orgs/${encodeURIComponent(organizationSlug)}/projects/${encodeURIComponent(projectId)}/files`;
}

export function sortFilesByPath(files: ProjectFileRecord[]) {
  return keepOneFilePerPath(files).toSorted((a, b) =>
    a.sourcePath.localeCompare(b.sourcePath, undefined, { sensitivity: "base" }),
  );
}

/** Throws a failed load to the error boundary, which says why and offers to try again. */
function LoadedProjectFiles({
  error,
  ...list
}: ComponentProps<typeof ProjectFilesList<ProjectFileRecord>> & { error: unknown }) {
  if (error) {
    throw error;
  }
  return (
    <Rows spacing="0" {...filesListIn("page")}>
      <ProjectFilesList {...list} />
    </Rows>
  );
}

export function ProjectFilesTreePanel({
  organizationSlug,
  projectId,
  selectedSourcePath,
  searchQuery,
  onClearSearch,
  onLoadedFilesChange,
  onOpenFile,
  onNearFile,
  openFailure,
  fileActions,
  branch = null,
  locale = null,
  isLocaleLoading = false,
  canUploadSources = true,
  uploadedMark,
  doneLabelAt,
  deletedFile = null,
}: {
  organizationSlug: string;
  projectId: string;
  selectedSourcePath: string | null;
  /** From the field at the top of the page. */
  searchQuery: string;
  onClearSearch: () => void;
  onLoadedFilesChange?: (files: ProjectFileRecord[]) => void;
  onOpenFile: ComponentProps<typeof ProjectFilesList>["onOpenFile"];
  onNearFile?: (sourcePath: string) => void;
  /** Why the file someone just pressed did not open. */
  openFailure?: ReactNode;
  fileActions?: FileActions<ProjectFileRecord>;
  branch?: string | null;
  /** The target language whose work the files show, or `ALL_LANGUAGES`. */
  locale?: string | null;
  /** The languages of the project are not known yet, so `locale` can still come. */
  isLocaleLoading?: boolean;
  /** Whether the person's role may upload source files, so an empty list says how. */
  canUploadSources?: boolean;
  /** Says that files were just uploaded, beside the title of the list they are now in. */
  uploadedMark?: ReactNode;
  /** What was just done to a file, shown on its row: `labelAt` of `useDoneMark`. */
  doneLabelAt?: (sourcePath: string) => string | null;
  /** Stays listed while it is set, so its row can say that it was deleted. */
  deletedFile?: ProjectFileRecord | null;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const { client: goSvcClient } = useGoSvcClient();
  const [fileLimit, setFileLimit] = useState(PROJECT_FILES_PAGE_SIZE);
  const [autoAdvanceExhausted, setAutoAdvanceExhausted] = useState(false);
  const fetchLimit = Math.min(fileLimit + 1, PROJECT_FILES_MAX_LIMIT);
  const queryKey = projectFilesQueryKey(organizationSlug, projectId, fetchLimit, branch);
  const loadFailedMessage = intl.formatMessage(messages.loadFailed);
  const [isLive, setIsLive] = useState(false);
  const filesQuery = useQuery({
    queryKey,
    queryFn: () =>
      fetchProjectFiles(
        goSvcClient,
        organizationSlug,
        projectId,
        fetchLimit,
        branch,
        loadFailedMessage,
      ),
    placeholderData: () => findCachedProjectFiles(queryClient, organizationSlug, projectId, branch),
    refetchInterval: (query) =>
      hasImportInProgress(query.state.data)
        ? livePollInterval(isLive, query, sourceFileIngestPollIntervalMs)
        : false,
  });
  useProjectStatusChanges({
    projectId,
    kind: "imports",
    enabled: hasImportInProgress(filesQuery.data),
    onChange: () => void queryClient.invalidateQueries({ queryKey }),
    onLive: setIsLive,
    // The list is long to read, and a repository's files are imported one after another.
    minIntervalMs: sourceFileIngestPollIntervalMs,
  });

  const showsMarks = showsTranslationSourceMarks(projectId, branch);
  // Files sent to another project as its source; a failure only leaves them unmarked.
  const sendsQuery = useQuery({
    queryKey: translationAsSourceSendsQueryKey(organizationSlug, projectId),
    enabled: showsMarks,
    queryFn: () => fetchTranslationAsSourceSends(organizationSlug, projectId),
    // Read again each time the page opens, so an approval made in the editor is seen.
    staleTime: 0,
  });
  // Files sent here from another project; a failure only leaves them unmarked.
  const receiptsQuery = useQuery({
    queryKey: translationAsSourceReceiptsQueryKey(organizationSlug, projectId),
    enabled: showsMarks,
    queryFn: () => fetchTranslationAsSourceReceipts(organizationSlug, projectId),
    staleTime: 0,
  });

  const progressQuery = useQuery({
    queryKey: projectFileProgressQueryKey(organizationSlug, projectId, locale ?? "", branch),
    enabled: locale !== null,
    queryFn: () =>
      fetchProjectFileProgress(goSvcClient, organizationSlug, projectId, locale ?? "", branch),
    // Read again each time the page opens, so work done in the editor is seen.
    staleTime: 0,
  });

  const fetchedFiles = useMemo(() => filesQuery.data ?? [], [filesQuery.data]);
  const hasMoreFiles = fetchedFiles.length > fileLimit && fileLimit < PROJECT_FILES_MAX_LIMIT;
  const files = useMemo(
    () => sortFilesByPath(fetchedFiles.slice(0, fileLimit)),
    [fetchedFiles, fileLimit],
  );
  const shownFiles = useMemo(
    () => (deletedFile ? sortFilesByPath([...files, deletedFile]) : files),
    [deletedFile, files],
  );

  useEffect(() => {
    setAutoAdvanceExhausted(false);
    setFileLimit(PROJECT_FILES_PAGE_SIZE);
  }, [organizationSlug, projectId, branch]);

  useEffect(() => {
    setAutoAdvanceExhausted(false);
  }, [selectedSourcePath]);

  useEffect(() => {
    onLoadedFilesChange?.(files);
  }, [files, onLoadedFilesChange]);

  useEffect(() => {
    if (
      autoAdvanceExhausted ||
      !selectedSourcePath ||
      filesQuery.isLoading ||
      filesQuery.isFetching
    ) {
      return;
    }

    const selectedFileLoaded = files.some((file) => file.sourcePath === selectedSourcePath);
    if (selectedFileLoaded) {
      return;
    }

    if (!hasMoreFiles || fileLimit >= PROJECT_FILES_MAX_LIMIT) {
      setAutoAdvanceExhausted(true);
      return;
    }

    setFileLimit((currentLimit) =>
      Math.min(currentLimit + PROJECT_FILES_PAGE_SIZE, PROJECT_FILES_MAX_LIMIT),
    );
  }, [
    autoAdvanceExhausted,
    fileLimit,
    files,
    filesQuery.isFetching,
    filesQuery.isLoading,
    hasMoreFiles,
    selectedSourcePath,
  ]);

  const invalidateFiles = () => {
    void queryClient.invalidateQueries({
      queryKey: projectFilesQueryKey(organizationSlug, projectId),
    });
  };

  const loadMoreFiles = () =>
    setFileLimit((currentLimit) =>
      Math.min(currentLimit + PROJECT_FILES_PAGE_SIZE, PROJECT_FILES_MAX_LIMIT),
    );

  const loadingRows = useLoadingRows(
    `project-files:${organizationSlug}:${projectId}`,
    filesQuery.isLoading ? null : files.length,
  );
  const isProgressLoading = locale === null ? isLocaleLoading : progressQuery.isLoading;
  const work = useMemo(
    () => addUpFilesWork(files, progressQuery.data ?? []),
    [files, progressQuery.data],
  );

  return (
    <Rows spacing="2u">
      {/* The list says itself that it is empty, or did not load. */}
      {filesQuery.isLoading || files.length > 0 || uploadedMark ? (
        <ProjectFilesHeader
          isLoading={filesQuery.isLoading}
          count={files.length}
          hasMore={hasMoreFiles}
          mark={uploadedMark}
          work={filesQuery.isLoading || (isProgressLoading && files.length > 0) ? "loading" : work}
        />
      ) : null}
      {filesQuery.isLoading ? (
        <ProjectFilesTableLoading rows={loadingRows} />
      ) : (
        <ProjectFilesErrorBoundary
          organizationSlug={organizationSlug}
          resetKeys={queryKey}
          onReset={invalidateFiles}
          className="flex min-h-0 flex-1 flex-col"
        >
          <LoadedProjectFiles
            error={loadingError(filesQuery)}
            isProviderProject={getProjectWorkspaceCapabilities({ projectId }).isProviderProject}
            canUpload={canUploadSources}
            syncLink={<OrgNavLink href={buildProjectPath(organizationSlug, projectId, "sync")} />}
            files={shownFiles}
            selectedSourcePath={selectedSourcePath}
            searchQuery={searchQuery}
            onClearSearch={onClearSearch}
            onOpenFile={onOpenFile}
            onNearFile={onNearFile}
            openFailure={openFailure}
            fileActions={fileActions}
            fileSends={showsMarks ? sendsQuery.data : undefined}
            fileReceipts={showsMarks ? receiptsQuery.data : undefined}
            fileProgress={progressQuery.data}
            isProgressLoading={isProgressLoading}
            doneLabelAt={doneLabelAt}
            progressFailure={
              progressQuery.isLoadingError && files.length > 0
                ? {
                    retrying: progressQuery.isFetching,
                    onRetry: () => void progressQuery.refetch(),
                  }
                : undefined
            }
            more={
              hasMoreFiles ? { loading: filesQuery.isFetching, onLoad: loadMoreFiles } : undefined
            }
          />
        </ProjectFilesErrorBoundary>
      )}
    </Rows>
  );
}
