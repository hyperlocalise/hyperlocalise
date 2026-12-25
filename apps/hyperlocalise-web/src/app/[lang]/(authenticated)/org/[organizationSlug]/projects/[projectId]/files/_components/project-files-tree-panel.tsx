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
import type { ReactNode } from "react";
import { useEffect, useMemo, useState } from "react";
import type { QueryClient } from "@tanstack/react-query";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";

import type {
  ProjectFileProgressRecord,
  ProjectFileRecord,
} from "@/api/routes/project/project.schema";
import { Button } from "@/components/ui/button";
import { apiClient } from "@/lib/api-client-instance";
import { FailureNotice } from "@/components/ui/failure-notice";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Box } from "@/components/ui/layout/box";
import { Spinner } from "@/components/ui/spinner";
import { TypographyP } from "@/components/ui/typography";
import { readApiResponseError } from "@/lib/api-error";
import type { GoSvcClient } from "@/lib/go-svc/go-svc-client";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { livePollInterval, useProjectStatusChanges } from "@/lib/harmonia/use-project-status";
import { parseProviderProjectId } from "@/lib/providers/jobs/tms-provider-resource-id";
import { getProjectWorkspaceCapabilities } from "@/lib/projects/workspace-resource-capabilities";
import {
  isSourceFileIngestInProgress,
  sourceFileIngestPollIntervalMs,
} from "@/lib/projects/files/source-file-ingest-state";

import { ProjectSectionTitle } from "../../_components/project-page-shell";
import { ProjectFilesErrorBoundary } from "./project-files-error-boundary";
import { ProjectFilesTable } from "@/packages/files/browsing-files/project-files-table";
import type { FileActions } from "@/packages/files/browsing-files/file-actions";
import type {
  ProjectFilesTreeFileReceipts,
  ProjectFilesTreeFileSends,
} from "@/packages/files/browsing-files/project-files-tree";
import { ProjectFilesEmpty } from "@/packages/files/browsing-files/project-files-empty";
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
  const exactKey = projectFilesQueryKey(organizationSlug, projectId, undefined, branch ?? null);
  const exact = queryClient.getQueryData<ProjectFileRecord[]>(exactKey);
  if (exact?.length) {
    return exact;
  }

  // Never reuse another branch's cached file list while the branch query loads.
  if (branch?.trim()) {
    return undefined;
  }

  const prefix = ["project-files", organizationSlug, projectId] as const;
  const entries = queryClient.getQueriesData<ProjectFileRecord[]>({ queryKey: prefix });
  let best: ProjectFileRecord[] | undefined;

  for (const [, data] of entries) {
    if (!data?.length) {
      continue;
    }

    if (!best || data.length > best.length) {
      best = data;
    }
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

export function projectFileProgressQueryKey(
  organizationSlug: string,
  projectId: string,
  locale: string,
  branch: string | null = null,
) {
  return ["project-file-progress", organizationSlug, projectId, locale, branch] as const;
}

/** Stands for all target languages added up, where a locale is expected. */
export const ALL_LANGUAGES = "all";

/**
 * Per-file progress for one locale, or in a native project for `ALL_LANGUAGES`. Native projects read go-svc for one branch (the default branch
 * when `branch` is null); TMS projects read Hono.
 */
export async function fetchProjectFileProgress(
  goSvcClient: GoSvcClient,
  organizationSlug: string,
  projectId: string,
  locale: string,
  branch: string | null = null,
): Promise<ProjectFileProgressRecord[]> {
  if (parseProviderProjectId(projectId)) {
    const response = await apiClient.api.orgs[":organizationSlug"].projects[":projectId"][
      "file-progress"
    ].$get({
      param: { organizationSlug, projectId },
      query: { locale },
    });
    if (!response.ok) {
      throw await readApiResponseError(response, "Couldn't load file progress");
    }
    const body = await response.json();
    return "files" in body ? body.files : [];
  }

  const body = await goSvcClient.project.fileProgress(
    organizationSlug,
    projectId,
    locale === ALL_LANGUAGES ? null : locale,
    { branch },
  );
  return body.files;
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

function ProjectFilesTreeBody({
  projectId,
  files,
  selectedSourcePath,
  onSelectSourcePath,
  onActivateFile,
  contentEditorOpenHint,
  fileActions,
  fileSends,
  fileReceipts,
  fileProgress,
  canUploadSources,
  doneLabelAt,
}: {
  projectId: string;
  files: ProjectFileRecord[];
  selectedSourcePath: string | null;
  onSelectSourcePath: (sourcePath: string | null) => void;
  onActivateFile?: (sourcePath: string) => void;
  contentEditorOpenHint?: string | null;
  fileActions?: FileActions<ProjectFileRecord>;
  fileSends?: ProjectFilesTreeFileSends;
  fileReceipts?: ProjectFilesTreeFileReceipts;
  fileProgress?: readonly ProjectFileProgressRecord[];
  canUploadSources: boolean;
  doneLabelAt?: (sourcePath: string) => string | null;
}) {
  const projectCapabilities = getProjectWorkspaceCapabilities({ projectId });
  const isProviderProject = projectCapabilities.isProviderProject;

  if (files.length === 0) {
    return <ProjectFilesEmpty isProviderProject={isProviderProject} canUpload={canUploadSources} />;
  }

  return (
    <Box
      display="flex"
      minHeight="0"
      flexSize="grow"
      flexDirection="column"
      spacing="1u"
      padding="1u"
    >
      {onActivateFile && selectedSourcePath && contentEditorOpenHint ? (
        <Box
          borderRadius="medium"
          border="standard"
          background="canvas"
          paddingX="2u"
          paddingY="1.5u"
        >
          <TypographyP font="mono" lineClamp={1} size="xsmall" tone="content">
            {selectedSourcePath}
          </TypographyP>
          <TypographyP size="xsmall" tone="subtle">
            {contentEditorOpenHint}
          </TypographyP>
        </Box>
      ) : null}
      <Box minHeight="0" flexSize="grow">
        <ProjectFilesTable
          fileProgress={fileProgress}
          files={files}
          selectedSourcePath={selectedSourcePath}
          onSelectFile={onSelectSourcePath}
          onActivateFile={onActivateFile}
          fileActions={fileActions}
          fileSends={fileSends}
          fileReceipts={fileReceipts}
          doneLabelAt={doneLabelAt}
        />
      </Box>
    </Box>
  );
}

function ProjectFilesTreeQueryResult({
  error,
  projectId,
  files,
  selectedSourcePath,
  onSelectSourcePath,
  onActivateFile,
  contentEditorOpenHint,
  fileActions,
  fileSends,
  fileReceipts,
  fileProgress,
  canUploadSources,
  doneLabelAt,
}: {
  error: unknown;
  projectId: string;
  files: ProjectFileRecord[];
  selectedSourcePath: string | null;
  onSelectSourcePath: (sourcePath: string | null) => void;
  onActivateFile?: (sourcePath: string) => void;
  contentEditorOpenHint?: string | null;
  fileActions?: FileActions<ProjectFileRecord>;
  fileSends?: ProjectFilesTreeFileSends;
  fileReceipts?: ProjectFilesTreeFileReceipts;
  fileProgress?: readonly ProjectFileProgressRecord[];
  canUploadSources: boolean;
  doneLabelAt?: (sourcePath: string) => string | null;
}) {
  if (error) {
    throw error;
  }

  return (
    <ProjectFilesTreeBody
      projectId={projectId}
      files={files}
      selectedSourcePath={selectedSourcePath}
      onSelectSourcePath={onSelectSourcePath}
      onActivateFile={onActivateFile}
      contentEditorOpenHint={contentEditorOpenHint}
      fileActions={fileActions}
      fileSends={fileSends}
      fileReceipts={fileReceipts}
      fileProgress={fileProgress}
      canUploadSources={canUploadSources}
      doneLabelAt={doneLabelAt}
    />
  );
}

export function ProjectFilesTreePanel({
  organizationSlug,
  projectId,
  selectedSourcePath,
  onSelectSourcePath,
  onLoadedFilesChange,
  onActivateFile,
  contentEditorOpenHint = null,
  headerActions,
  fileActions,
  branch = null,
  locale = null,
  canUploadSources = true,
  uploadedMark,
  doneLabelAt,
  deletedFile = null,
}: {
  organizationSlug: string;
  projectId: string;
  selectedSourcePath: string | null;
  onSelectSourcePath: (sourcePath: string | null) => void;
  onLoadedFilesChange?: (files: ProjectFileRecord[]) => void;
  onActivateFile?: (sourcePath: string) => void;
  contentEditorOpenHint?: string | null;
  headerActions?: ReactNode;
  fileActions?: FileActions<ProjectFileRecord>;
  branch?: string | null;
  /** The target language whose work the files show, or `ALL_LANGUAGES`. */
  locale?: string | null;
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

  return (
    <>
      <Box
        tagName="header"
        display="flex"
        flexSize="fixed"
        alignY="center"
        alignX="spaceBetween"
        spacing="1.5u"
        border="bottom"
        paddingX="2u"
        paddingY="1u"
      >
        <Rows spacing="0.25u" minWidth="0">
          <Row spacing="1u" spacingY="0" alignY="center" wrap="wrap" constrainChildren={false}>
            <ProjectSectionTitle>
              <FormattedMessage {...messages.projectFilesTitle} />
            </ProjectSectionTitle>
            {uploadedMark}
          </Row>
          <TypographyP size="small" tone="subtle">
            {filesQuery.isLoading ? (
              <FormattedMessage {...messages.loading} />
            ) : filesQuery.isError ? (
              <FormattedMessage {...messages.couldNotLoad} />
            ) : hasMoreFiles ? (
              <FormattedMessage {...messages.fileCountMore} values={{ count: files.length }} />
            ) : (
              <FormattedMessage {...messages.fileCount} values={{ count: files.length }} />
            )}
          </TypographyP>
        </Rows>
        {headerActions ? (
          <Box
            display="flex"
            flexSize="fixed"
            flexWrap="wrap"
            alignY="center"
            alignX="end"
            spacing="1u"
          >
            {headerActions}
          </Box>
        ) : filesQuery.isFetching && !filesQuery.isLoading ? (
          <Spinner />
        ) : null}
      </Box>

      {filesQuery.isLoading ? (
        <Box padding="2u">
          <TypographyP size="small" tone="subtle">
            <FormattedMessage {...messages.loadingFiles} />
          </TypographyP>
        </Box>
      ) : (
        <ProjectFilesErrorBoundary
          organizationSlug={organizationSlug}
          scope="tree"
          resetKeys={queryKey}
          onReset={invalidateFiles}
          className="flex min-h-0 flex-1 flex-col"
        >
          {progressQuery.isError && files.length > 0 ? (
            <Box flexSize="fixed" paddingX="1u" paddingTop="1u">
              <FailureNotice
                title={intl.formatMessage(messages.progressFailed)}
                action={
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    pending={progressQuery.isFetching}
                    onClick={() => void progressQuery.refetch()}
                  >
                    <FormattedMessage {...messages.tryAgain} />
                  </Button>
                }
              />
            </Box>
          ) : null}
          <ProjectFilesTreeQueryResult
            error={filesQuery.isError ? filesQuery.error : null}
            projectId={projectId}
            files={shownFiles}
            selectedSourcePath={selectedSourcePath}
            onSelectSourcePath={onSelectSourcePath}
            onActivateFile={onActivateFile}
            contentEditorOpenHint={contentEditorOpenHint}
            fileActions={fileActions}
            fileSends={showsMarks ? sendsQuery.data : undefined}
            fileReceipts={showsMarks ? receiptsQuery.data : undefined}
            fileProgress={progressQuery.data}
            canUploadSources={canUploadSources}
            doneLabelAt={doneLabelAt}
          />
          {hasMoreFiles ? (
            <Box flexSize="fixed" border="top" padding="1u">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                width="full"
                pending={filesQuery.isFetching}
                pendingLabel={<FormattedMessage {...messages.loadingMore} />}
                onClick={() => {
                  setFileLimit((currentLimit) =>
                    Math.min(currentLimit + PROJECT_FILES_PAGE_SIZE, PROJECT_FILES_MAX_LIMIT),
                  );
                }}
              >
                <FormattedMessage {...messages.loadMore} />
              </Button>
            </Box>
          ) : null}
        </ProjectFilesErrorBoundary>
      )}
    </>
  );
}
