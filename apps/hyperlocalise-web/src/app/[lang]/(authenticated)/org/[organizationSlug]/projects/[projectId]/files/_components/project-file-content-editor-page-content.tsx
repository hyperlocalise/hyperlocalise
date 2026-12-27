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
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, type ComponentProps } from "react";
import { ArrowLeftIcon } from "@phosphor-icons/react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";

import { useFailureNotice } from "@/components/ui/failure-notice";
import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Spinner } from "@/components/ui/spinner";
import { TypographyP } from "@/components/ui/typography";
import { ContentEditorWorkspaceSkeleton } from "@/components/content-editor/workspace/content-editor-workspace";
import { ContentEditorBrazeIngestButton } from "@/components/content-editor/page/content-editor-braze-ingest-button";
import { ContentEditorBrazePushButton } from "@/components/content-editor/page/content-editor-braze-push-button";
import { ContentEditorCustomerIoIngestButton } from "@/components/content-editor/page/content-editor-customer-io-ingest-button";
import { ContentEditorCustomerIoPushButton } from "@/components/content-editor/page/content-editor-customer-io-push-button";
import { ContentEditorIterableIngestButton } from "@/components/content-editor/page/content-editor-iterable-ingest-button";
import { ContentEditorIterablePushButton } from "@/components/content-editor/page/content-editor-iterable-push-button";
import { ContentEditorGoogleDriveIngestButton } from "@/components/content-editor/page/content-editor-google-drive-ingest-button";
import { ContentEditorGoogleDrivePushButton } from "@/components/content-editor/page/content-editor-google-drive-push-button";
import { ContentEditorIntercomIngestButton } from "@/components/content-editor/page/content-editor-intercom-ingest-button";
import { ContentEditorIntercomPushButton } from "@/components/content-editor/page/content-editor-intercom-push-button";
import { ContentEditorHubspotIngestButton } from "@/components/content-editor/page/content-editor-hubspot-ingest-button";
import { ContentEditorHubspotPushButton } from "@/components/content-editor/page/content-editor-hubspot-push-button";
import { ContentEditorMailchimpIngestButton } from "@/components/content-editor/page/content-editor-mailchimp-ingest-button";
import { ContentEditorMailchimpPushButton } from "@/components/content-editor/page/content-editor-mailchimp-push-button";
import { ContentEditorLoopsIngestButton } from "@/components/content-editor/page/content-editor-loops-ingest-button";
import { ContentEditorLoopsPushButton } from "@/components/content-editor/page/content-editor-loops-push-button";
import { ContentEditorSanityIngestButton } from "@/components/content-editor/page/content-editor-sanity-ingest-button";
import { ContentEditorSanityPushButton } from "@/components/content-editor/page/content-editor-sanity-push-button";
import { ContentEditorWebflowIngestButton } from "@/components/content-editor/page/content-editor-webflow-ingest-button";
import { ContentEditorWebflowPushButton } from "@/components/content-editor/page/content-editor-webflow-push-button";
import { ContentEditorStoryblokIngestButton } from "@/components/content-editor/page/content-editor-storyblok-ingest-button";
import { ContentEditorStoryblokPushButton } from "@/components/content-editor/page/content-editor-storyblok-push-button";
import { ContentEditorZendeskIngestButton } from "@/components/content-editor/page/content-editor-zendesk-ingest-button";
import { ContentEditorZendeskPushButton } from "@/components/content-editor/page/content-editor-zendesk-push-button";
import { ContentEditorNotionIngestButton } from "@/components/content-editor/page/content-editor-notion-ingest-button";
import { ContentEditorNotionPushButton } from "@/components/content-editor/page/content-editor-notion-push-button";
import { ContentEditorPageRoot } from "@/components/content-editor/page/content-editor-page-root";
import { createContentEditorLoadingWorkspaceState } from "@/components/content-editor/project-file/project-file-content-editor-mapper";
import { ProjectFileContentEditorWorkspace } from "@/components/content-editor/project-file/project-file-content-editor-workspace";
import {
  attemptCatPageNavigation,
  type ContentEditorPageNavigationGuardRef,
} from "@/components/content-editor/workspace/content-editor-page-navigation-guard";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { useHarmoniaReads } from "@/lib/harmonia/harmonia-provider";
import { useIsUnconfirmed } from "@/lib/harmonia/use-is-unconfirmed";
import { parseProviderProjectId } from "@/lib/providers/jobs/tms-provider-resource-id";
import { supportsProviderContentEditorFile } from "@/lib/providers/capabilities/provider-content-editor-capabilities";
import { CONTENT_EDITOR_ALL_FILES_SOURCE_PATH } from "@/lib/projects/content-editor-all-files";
import {
  parseProjectFileContentEditorSearchParams,
  buildProjectFileContentEditorAllFilesHref,
  buildProjectFileContentEditorHref,
  canOpenProjectFileContentEditor,
  hasProjectFileContentEditorIdentityFromUrl,
  resolveProjectContentEditorTargetLocale,
  resolveProjectFileContentEditorTargetLocale,
  resolveProjectFileContentEditorTargetLocaleResolution,
  resolveProjectFileContentEditorTargetLocales,
} from "@/lib/projects/project-file-content-editor-routing";
import {
  parseCatWorkspaceQueueAdvancedParam,
  parseCatWorkspaceQueueFilterParam,
  parseCatWorkspaceQueueFilterQualifierParam,
  parseCatWorkspaceQueueSortParam,
  parseCatWorkspaceSearchParam,
  buildCatNavigationSearchParams,
} from "@/lib/projects/content-editor/content-editor-workspace-query-params";
import type { ContentEditorAdvancedQueueFilter } from "@/lib/projects/content-editor/content-editor-advanced-queue-filter";
import type {
  ContentEditorQueueFilter,
  ContentEditorQueueSort,
} from "@/packages/content-editor/filtering-strings/queue-filter";

import {
  ProjectPageShell,
  translationProjectQueryKey,
  useProjectPageQuery,
} from "../../_components/project-page-shell";
import { useContentEditorRepositoryScope } from "../../jobs/[jobId]/strings/_components/use-content-editor-repository-scope";
import {
  fetchProjectFiles,
  fetchProjectHiddenFileIds,
  findCachedProjectFiles,
  markHiddenProjectFiles,
  PROJECT_FILES_MAX_LIMIT,
  projectFilesQueryKey,
  projectHiddenFilesQueryKey,
  sortFilesByPath,
} from "./project-files-tree-panel";
import { ContentEditorFileProgressSync } from "./content-editor-file-progress-sync";
import { ContentEditorLocaleProgressSync } from "./content-editor-locale-progress-sync";
import { projectFileCatPageContentMessages as messages } from "./project-file-content-editor-page-content.messages";

export function ProjectFileContentEditorPageContent(
  props: ComponentProps<typeof ProjectFileContentEditorPageContentInner>,
) {
  const searchParams = useSearchParams();
  // File/locale changes within the editor are client navigation. Keep the page
  // and file tree mounted; native history also updates Back/Forward through Next.
  const live = searchParams?.has("sourcePath") ? Object.fromEntries(searchParams.entries()) : null;
  return (
    <ProjectFileContentEditorPageContentInner
      {...props}
      {...(live
        ? {
            ...parseProjectFileContentEditorSearchParams(live),
            initialQueueFilter: parseCatWorkspaceQueueFilterParam(live.queueFilter) ?? "all",
            initialQueueSort: parseCatWorkspaceQueueSortParam(live.queueSort) ?? "file_order",
            initialSearch: parseCatWorkspaceSearchParam(live.search),
            initialQueueFilterQualifier: parseCatWorkspaceQueueFilterQualifierParam(
              live.queueFilterQualifier,
            ),
            initialQueueAdvanced: parseCatWorkspaceQueueAdvancedParam(live.queueAdvanced),
          }
        : {})}
    />
  );
}

function ProjectFileContentEditorPageContentInner({
  organizationSlug,
  projectId,
  sourcePath,
  allFiles = false,
  contentEditorAllFilesEnabled = false,
  highlightLocale,
  initialSegmentKey = null,
  initialQueueFilter = "all",
  initialQueueSort = "file_order",
  initialSearch = "",
  initialQueueFilterQualifier,
  initialQueueAdvanced,
  externalResourceId = null,
  resourceType = null,
  branch = null,
  sourcePaths = null,
  canWriteDictionaries = false,
  canReviewQaFindings = false,
  canImportTranslations = false,
  canManageAutomations = false,
  canHideFiles = false,
}: {
  organizationSlug: string;
  projectId: string;
  sourcePath: string | null;
  allFiles?: boolean;
  contentEditorAllFilesEnabled?: boolean;
  highlightLocale: string | null;
  initialSegmentKey?: string | null;
  initialQueueFilter?: ContentEditorQueueFilter;
  initialQueueSort?: ContentEditorQueueSort;
  initialSearch?: string;
  initialQueueFilterQualifier?: string;
  initialQueueAdvanced?: ContentEditorAdvancedQueueFilter;
  externalResourceId?: string | null;
  resourceType?: "file" | "key" | null;
  branch?: string | null;
  sourcePaths?: string | null;
  canWriteDictionaries?: boolean;
  /** Whether the role may review QA findings and mark MQM errors. */
  canReviewQaFindings?: boolean;
  /** Whether the role may import a bilingual file. */
  canImportTranslations?: boolean;
  canManageAutomations?: boolean;
  /** Managers and above hide native files from the files panel for everyone on the project. */
  canHideFiles?: boolean;
}) {
  const intl = useIntl();
  const hideFailure = useFailureNotice();
  const router = useRouter();
  const pageNavigationGuardRef = useRef<ContentEditorPageNavigationGuardRef["current"]>(null);
  const queryClient = useQueryClient();
  const { client: goSvcClient } = useGoSvcClient();
  const hasFileReference = Boolean(sourcePath) || allFiles;
  const projectQuery = useProjectPageQuery(organizationSlug, projectId, {
    enabled: hasFileReference,
  });
  const filesHref = useMemo(() => {
    const params = new URLSearchParams();
    if (sourcePath) {
      params.set("sourcePath", sourcePath);
    }
    if (highlightLocale) {
      params.set("locale", highlightLocale);
    }
    if (branch) {
      params.set("branch", branch);
    }
    const query = params.toString();
    return `/org/${organizationSlug}/projects/${encodeURIComponent(projectId)}/files${
      query ? `?${query}` : ""
    }`;
  }, [branch, highlightLocale, organizationSlug, projectId, sourcePath]);
  const canOpenFromUrlIdentity = hasProjectFileContentEditorIdentityFromUrl({
    sourcePath,
    externalResourceId,
    highlightLocale,
  });

  const filesQueryKey = projectFilesQueryKey(
    organizationSlug,
    projectId,
    PROJECT_FILES_MAX_LIMIT,
    branch,
  );
  const filesQuery = useQuery({
    queryKey: filesQueryKey,
    queryFn: () =>
      fetchProjectFiles(
        goSvcClient,
        organizationSlug,
        projectId,
        PROJECT_FILES_MAX_LIMIT,
        branch,
        intl.formatMessage(messages.unableToLoad),
      ),
    enabled: hasFileReference,
    placeholderData: () => findCachedProjectFiles(queryClient, organizationSlug, projectId, branch),
  });
  const hiddenFilesQuery = useQuery({
    queryKey: projectHiddenFilesQueryKey(organizationSlug, projectId),
    queryFn: () => fetchProjectHiddenFileIds(organizationSlug, projectId),
    enabled: hasFileReference && Boolean(parseProviderProjectId(projectId)),
  });

  const contentEditorFiles = useMemo(
    () =>
      markHiddenProjectFiles(
        sortFilesByPath(filesQuery.data ?? []).filter((entry) =>
          canOpenProjectFileContentEditor(entry),
        ),
        hiddenFilesQuery.data,
      ),
    [filesQuery.data, hiddenFilesQuery.data],
  );

  const canUseAllFiles = contentEditorAllFilesEnabled;
  // With Harmonia, a page starts with what an earlier visit loaded. That is good to look at, but not
  // to choose a file or a language by, or to say that a file is missing. The same goes for what
  // another page loaded, and for the files of another list that stand in for these.
  const keepsAnswers = useHarmoniaReads() !== null;
  const isProjectSaved = useIsUnconfirmed(translationProjectQueryKey(organizationSlug, projectId));
  const areFilesSaved = useIsUnconfirmed(filesQueryKey);
  const isProjectUnconfirmed =
    isProjectSaved ||
    (keepsAnswers && projectQuery.isFetching && !projectQuery.isFetchedAfterMount);
  const areFilesUnconfirmed =
    areFilesSaved || (keepsAnswers && filesQuery.isFetching && !filesQuery.isFetchedAfterMount);

  useEffect(() => {
    if (!allFiles || canUseAllFiles || !projectQuery.data) {
      return;
    }
    if (isProjectUnconfirmed || areFilesUnconfirmed) {
      return;
    }

    const fallbackFile = contentEditorFiles[0];
    if (!fallbackFile) {
      router.replace(filesHref);
      return;
    }

    const href = buildProjectFileContentEditorHref(
      organizationSlug,
      projectId,
      fallbackFile,
      highlightLocale,
      branch,
      projectQuery.data.targetLocales,
    );
    if (href) {
      router.replace(href);
    }
  }, [
    allFiles,
    areFilesUnconfirmed,
    branch,
    canUseAllFiles,
    contentEditorFiles,
    filesHref,
    highlightLocale,
    isProjectUnconfirmed,
    organizationSlug,
    projectId,
    projectQuery.data,
    router,
  ]);

  const repositoryPreferencePath = allFiles ? CONTENT_EDITOR_ALL_FILES_SOURCE_PATH : sourcePath;
  const repositoryScope = useContentEditorRepositoryScope({
    organizationSlug,
    projectId,
    enabled: hasFileReference,
    preferencePath: repositoryPreferencePath ?? null,
  });

  useEffect(() => {
    if (!allFiles || highlightLocale || !projectQuery.data || isProjectUnconfirmed) {
      return;
    }

    const resolved = resolveProjectContentEditorTargetLocale(projectQuery.data.targetLocales, null);
    if (!resolved) {
      return;
    }

    router.replace(
      buildProjectFileContentEditorAllFilesHref(organizationSlug, projectId, resolved, {
        branch,
        sourcePaths: sourcePaths ? sourcePaths.split(",") : null,
        basePath: "strings",
      }),
    );
  }, [
    allFiles,
    branch,
    highlightLocale,
    isProjectUnconfirmed,
    organizationSlug,
    projectId,
    projectQuery.data,
    router,
    sourcePaths,
  ]);

  if (!sourcePath && !allFiles) {
    return (
      <ProjectPageShell>
        <Box borderRadius="medium" border="standard" background="surface" padding="2u">
          <TypographyP size="small" tone="subtle">
            <FormattedMessage {...messages.chooseSourceFile} />
          </TypographyP>
          <Box paddingTop="2u">
            <Button variant="outline" size="sm" render={<Link href={filesHref} />}>
              <ArrowLeftIcon />
              <FormattedMessage {...messages.files} />
            </Button>
          </Box>
        </Box>
      </ProjectPageShell>
    );
  }

  const mayBeNewFile =
    areFilesUnconfirmed &&
    !allFiles &&
    !filesQuery.data?.some((entry) => entry.sourcePath === sourcePath);
  if (
    projectQuery.isLoading ||
    (!canOpenFromUrlIdentity && (filesQuery.isLoading || mayBeNewFile))
  ) {
    return (
      <ContentEditorPageRoot
        initialState={createContentEditorLoadingWorkspaceState({
          sourcePath: sourcePath ?? "",
          sourceLocale: "",
          targetLocale: highlightLocale ?? "",
        })}
        chrome={{
          files: [],
          selectedSourcePath: sourcePath,
          allFiles,
          canUseAllFiles: false,
          targetLocale: highlightLocale ?? "",
          targetLocales: [],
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
          onLocaleChange: () => undefined,
          filesHref,
        }}
      >
        <ContentEditorWorkspaceSkeleton />
      </ContentEditorPageRoot>
    );
  }

  // Not when a read in the background fails: that must not close the editor on someone who types.
  if (projectQuery.isLoadingError || (!canOpenFromUrlIdentity && filesQuery.isLoadingError)) {
    return (
      <ProjectPageShell>
        <Box borderRadius="medium" border="standard" background="surface" padding="2u">
          <TypographyP tone="critical" size="small">
            {projectQuery.isLoadingError && projectQuery.error instanceof Error
              ? projectQuery.error.message
              : filesQuery.error instanceof Error
                ? filesQuery.error.message
                : intl.formatMessage(messages.unableToLoad)}
          </TypographyP>
          <Box paddingTop="2u">
            <Button variant="outline" size="sm" render={<Link href={filesHref} />}>
              <ArrowLeftIcon />
              <FormattedMessage {...messages.files} />
            </Button>
          </Box>
        </Box>
      </ProjectPageShell>
    );
  }

  const file =
    filesQuery.data?.find((entry) => entry.sourcePath === sourcePath) ??
    (canOpenFromUrlIdentity && externalResourceId
      ? (filesQuery.data?.find(
          (entry) => entry.provider?.externalResourceId === externalResourceId,
        ) ?? null)
      : null);

  const resolvedExternalResourceId =
    externalResourceId ?? file?.provider?.externalResourceId ?? null;
  const resolvedResourceType = resourceType ?? file?.provider?.resourceType;

  if (!allFiles && !canOpenFromUrlIdentity && !file) {
    return (
      <ProjectPageShell>
        <Box borderRadius="medium" border="standard" background="surface" padding="2u">
          <TypographyP font="mono" size="small" tone="content">
            {sourcePath}
          </TypographyP>
          <Box paddingTop="1u">
            <TypographyP size="small" tone="subtle">
              <FormattedMessage {...messages.sourceFileMissing} />
            </TypographyP>
          </Box>
          <Box paddingTop="2u">
            <Button variant="outline" size="sm" render={<Link href={filesHref} />}>
              <ArrowLeftIcon />
              <FormattedMessage {...messages.files} />
            </Button>
          </Box>
        </Box>
      </ProjectPageShell>
    );
  }

  if (!allFiles && file?.provider && !supportsProviderContentEditorFile(file)) {
    return (
      <ProjectPageShell>
        <Box borderRadius="medium" border="standard" background="surface" padding="2u">
          <TypographyP size="small" tone="subtle">
            <FormattedMessage {...messages.providerTypeUnsupported} />
          </TypographyP>
          <Box paddingTop="2u">
            <Button variant="outline" size="sm" render={<Link href={filesHref} />}>
              <ArrowLeftIcon />
              <FormattedMessage {...messages.files} />
            </Button>
          </Box>
        </Box>
      </ProjectPageShell>
    );
  }

  const projectTargetLocales = projectQuery.data?.targetLocales;
  const workspaceTargetLocales = allFiles
    ? [...(projectTargetLocales ?? [])]
    : file
      ? resolveProjectFileContentEditorTargetLocales(file, projectTargetLocales)
      : [];
  const targetLocaleResolution = allFiles
    ? {
        requestedLocale: highlightLocale,
        status: (highlightLocale && workspaceTargetLocales.includes(highlightLocale)
          ? "exact"
          : workspaceTargetLocales[0]
            ? "fallback"
            : "none") as "exact" | "fallback" | "none",
        targetLocale: resolveProjectContentEditorTargetLocale(
          projectTargetLocales,
          highlightLocale,
        ),
        targetLocales: workspaceTargetLocales,
      }
    : file
      ? resolveProjectFileContentEditorTargetLocaleResolution(
          file,
          highlightLocale,
          projectTargetLocales,
        )
      : {
          requestedLocale: highlightLocale,
          status: highlightLocale ? ("exact" as const) : ("none" as const),
          targetLocale: highlightLocale,
          targetLocales: [],
        };
  const targetLocale = targetLocaleResolution.targetLocale;
  const localeFallbackMessage =
    targetLocaleResolution.status === "fallback" &&
    targetLocaleResolution.requestedLocale &&
    targetLocaleResolution.requestedLocale !== targetLocale
      ? intl.formatMessage(messages.localeFallback, {
          requestedLocale: targetLocaleResolution.requestedLocale,
          targetLocale,
        })
      : null;

  if (!targetLocale) {
    return (
      <ProjectPageShell>
        <Box borderRadius="medium" border="standard" background="surface" padding="2u">
          <TypographyP size="small" tone="subtle">
            <FormattedMessage {...messages.chooseTargetLocale} />
          </TypographyP>
          <Box paddingTop="2u">
            <Button variant="outline" size="sm" render={<Link href={filesHref} />}>
              <ArrowLeftIcon />
              <FormattedMessage {...messages.files} />
            </Button>
          </Box>
        </Box>
      </ProjectPageShell>
    );
  }

  const sourceLocale = projectQuery.data?.sourceLocale;
  if (projectQuery.isSuccess && !sourceLocale) {
    return (
      <ProjectPageShell>
        <Box borderRadius="medium" border="standard" background="surface" padding="2u">
          <TypographyP tone="critical" size="small">
            <FormattedMessage {...messages.missingSourceLocale} />
          </TypographyP>
        </Box>
      </ProjectPageShell>
    );
  }

  if (!sourceLocale) {
    return (
      <ProjectPageShell>
        <Box
          display="flex"
          minHeight="section"
          alignY="center"
          alignX="center"
          spacing="1u"
          borderRadius="medium"
          border="standard"
          background="surface"
          padding="2u"
        >
          <Spinner />
          <TypographyP size="small" tone="subtle">
            <FormattedMessage {...messages.loadingFile} />
          </TypographyP>
        </Box>
      </ProjectPageShell>
    );
  }

  const handleFileChange = (nextSourcePath: string | null) => {
    if (!nextSourcePath || (!allFiles && nextSourcePath === sourcePath)) {
      return;
    }

    const nextFile = contentEditorFiles.find((entry) => entry.sourcePath === nextSourcePath);
    if (!nextFile) {
      return;
    }

    attemptCatPageNavigation(pageNavigationGuardRef, () => {
      const nextLocale = resolveProjectFileContentEditorTargetLocale(
        nextFile,
        targetLocale ?? highlightLocale,
        projectTargetLocales,
      );
      const params = buildCatNavigationSearchParams(window.location.search, {
        sourcePath: nextFile.sourcePath,
        locale: nextLocale,
        externalResourceId: nextFile.provider?.externalResourceId ?? null,
        resourceType:
          nextFile.provider?.resourceType && nextFile.provider.resourceType !== "file"
            ? nextFile.provider.resourceType
            : null,
        branch,
        segment: null,
      });
      if (allFiles) {
        router.push(
          `/org/${organizationSlug}/projects/${encodeURIComponent(projectId)}/files/content-editor?${params.toString()}`,
        );
      } else {
        window.history.pushState(null, "", `?${params.toString()}`);
      }
    });
  };

  const handleSelectAllFiles = () => {
    attemptCatPageNavigation(pageNavigationGuardRef, () => {
      const params = buildCatNavigationSearchParams(window.location.search, {
        sourcePath: CONTENT_EDITOR_ALL_FILES_SOURCE_PATH,
        locale: targetLocale ?? highlightLocale,
        externalResourceId: null,
        resourceType: null,
        branch,
        segment: null,
      });
      router.push(
        `/org/${organizationSlug}/projects/${encodeURIComponent(projectId)}/strings?${params.toString()}`,
      );
    });
  };

  const handleRepositoryChange = (nextValue: string, destinationSourcePath?: string) => {
    repositoryScope.chooseRepository(nextValue, destinationSourcePath);
  };

  const handleLocaleChange = (nextLocale: string, segmentKey?: string) => {
    if (nextLocale === targetLocale) {
      return;
    }

    const navigate = () => {
      if (allFiles) {
        const params = buildCatNavigationSearchParams(window.location.search, {
          locale: nextLocale,
          sourcePath: CONTENT_EDITOR_ALL_FILES_SOURCE_PATH,
        });
        if (segmentKey) {
          params.set("segment", segmentKey);
          params.set("search", segmentKey);
          params.set("queueFilter", "all");
        }
        const section = "strings";
        router.push(
          `/org/${organizationSlug}/projects/${encodeURIComponent(projectId)}/${section}?${params.toString()}`,
        );
        return;
      }

      if (!sourcePath) {
        return;
      }

      const params = buildCatNavigationSearchParams(window.location.search, {
        sourcePath,
        locale: nextLocale,
        externalResourceId: resolvedExternalResourceId,
        resourceType:
          resolvedResourceType && resolvedResourceType !== "file" ? resolvedResourceType : null,
        branch,
      });

      if (segmentKey) {
        params.set("segment", segmentKey);
        params.set("search", segmentKey);
        params.set("queueFilter", "all");
      }
      window.history.pushState(null, "", `?${params.toString()}`);
    };

    if (segmentKey) navigate();
    else attemptCatPageNavigation(pageNavigationGuardRef, navigate);
  };

  const resolvedSourcePath = allFiles
    ? CONTENT_EDITOR_ALL_FILES_SOURCE_PATH
    : (sourcePath as string);
  const handleSetFileHidden = async (fileSourcePath: string, hidden: boolean) => {
    hideFailure.clear();
    try {
      await goSvcClient.project.setFileHidden(organizationSlug, projectId, {
        sourcePath: fileSourcePath,
        isHidden: hidden,
        branch,
      });
    } catch (error) {
      hideFailure.show(intl.formatMessage(messages.setFileHiddenFailed), error);
      return false;
    }
    await queryClient.invalidateQueries({
      queryKey: projectFilesQueryKey(organizationSlug, projectId),
    });
    return true;
  };
  // Provider files are hidden in their TMS, not here.
  const canHideNativeFiles = canHideFiles && !parseProviderProjectId(projectId);
  const pageActions = {
    filesHref,
    onSelectFile: handleFileChange,
    onSelectAllFiles: canUseAllFiles ? handleSelectAllFiles : undefined,
    onLocaleChange: handleLocaleChange,
    onRepositoryChange: handleRepositoryChange,
    onSetFileHidden: canHideNativeFiles ? handleSetFileHidden : undefined,
  };
  const repositoryBanner = repositoryScope.isError ? (
    <Box
      flexSize="fixed"
      border="bottom"
      paddingX={{ base: "1.5u", small: "2u", large: "3u" }}
      paddingY="0.5u"
    >
      <TypographyP size="xsmall" tone="subtle">
        <FormattedMessage {...messages.repositoriesLoadFailed} />
      </TypographyP>
    </Box>
  ) : null;

  return (
    <ContentEditorPageRoot
      initialState={createContentEditorLoadingWorkspaceState({
        sourcePath: resolvedSourcePath,
        sourceLocale,
        targetLocale,
      })}
      initialQueueFilter={initialQueueFilter}
      initialQueueSort={initialQueueSort}
      initialSearch={initialSearch}
      chrome={{
        files: contentEditorFiles,
        selectedSourcePath: sourcePath,
        allFiles,
        canUseAllFiles,
        targetLocale,
        targetLocales: workspaceTargetLocales,
        repositoryFullNames: repositoryScope.selectValues,
        selectedRepositoryFullName: repositoryScope.selectedValue,
        activitySourcePath: resolvedSourcePath,
        organizationSlug,
        projectId,
        showFileSidebar: contentEditorFiles.length > 0 || allFiles,
      }}
      back={{ to: "files", href: filesHref }}
      actions={pageActions}
      headerTrailing={
        canManageAutomations ? (
          <>
            <ContentEditorIntercomIngestButton
              organizationSlug={organizationSlug}
              projectId={projectId}
              canManageAutomations={canManageAutomations}
              sourcePath={sourcePath}
              pageNavigationGuardRef={pageNavigationGuardRef}
            />
            <ContentEditorIntercomPushButton
              organizationSlug={organizationSlug}
              projectId={projectId}
              canManageAutomations={canManageAutomations}
              sourcePath={sourcePath}
              pageNavigationGuardRef={pageNavigationGuardRef}
            />
            <ContentEditorSanityIngestButton
              organizationSlug={organizationSlug}
              projectId={projectId}
              canManageAutomations={canManageAutomations}
              sourcePath={sourcePath}
              pageNavigationGuardRef={pageNavigationGuardRef}
            />
            <ContentEditorSanityPushButton
              organizationSlug={organizationSlug}
              projectId={projectId}
              canManageAutomations={canManageAutomations}
              sourcePath={sourcePath}
              pageNavigationGuardRef={pageNavigationGuardRef}
            />
            <ContentEditorWebflowIngestButton
              organizationSlug={organizationSlug}
              projectId={projectId}
              canManageAutomations={canManageAutomations}
              sourcePath={sourcePath}
              pageNavigationGuardRef={pageNavigationGuardRef}
            />
            <ContentEditorWebflowPushButton
              organizationSlug={organizationSlug}
              projectId={projectId}
              canManageAutomations={canManageAutomations}
              sourcePath={sourcePath}
              pageNavigationGuardRef={pageNavigationGuardRef}
            />
            <ContentEditorStoryblokIngestButton
              organizationSlug={organizationSlug}
              projectId={projectId}
              canManageAutomations={canManageAutomations}
              sourcePath={sourcePath}
              pageNavigationGuardRef={pageNavigationGuardRef}
            />
            <ContentEditorStoryblokPushButton
              organizationSlug={organizationSlug}
              projectId={projectId}
              canManageAutomations={canManageAutomations}
              sourcePath={sourcePath}
              pageNavigationGuardRef={pageNavigationGuardRef}
            />
            <ContentEditorZendeskIngestButton
              organizationSlug={organizationSlug}
              projectId={projectId}
              canManageAutomations={canManageAutomations}
              sourcePath={sourcePath}
              pageNavigationGuardRef={pageNavigationGuardRef}
            />
            <ContentEditorZendeskPushButton
              organizationSlug={organizationSlug}
              projectId={projectId}
              canManageAutomations={canManageAutomations}
              sourcePath={sourcePath}
              pageNavigationGuardRef={pageNavigationGuardRef}
            />
            <ContentEditorNotionIngestButton
              organizationSlug={organizationSlug}
              projectId={projectId}
              canManageAutomations={canManageAutomations}
              sourcePath={sourcePath}
              pageNavigationGuardRef={pageNavigationGuardRef}
            />
            <ContentEditorNotionPushButton
              organizationSlug={organizationSlug}
              projectId={projectId}
              canManageAutomations={canManageAutomations}
              sourcePath={sourcePath}
              pageNavigationGuardRef={pageNavigationGuardRef}
            />
            <ContentEditorBrazeIngestButton
              organizationSlug={organizationSlug}
              projectId={projectId}
              canManageAutomations={canManageAutomations}
              sourcePath={sourcePath}
              pageNavigationGuardRef={pageNavigationGuardRef}
            />
            <ContentEditorBrazePushButton
              organizationSlug={organizationSlug}
              projectId={projectId}
              canManageAutomations={canManageAutomations}
              sourcePath={sourcePath}
              pageNavigationGuardRef={pageNavigationGuardRef}
            />
            <ContentEditorCustomerIoIngestButton
              organizationSlug={organizationSlug}
              projectId={projectId}
              canManageAutomations={canManageAutomations}
              sourcePath={sourcePath}
              pageNavigationGuardRef={pageNavigationGuardRef}
            />
            <ContentEditorCustomerIoPushButton
              organizationSlug={organizationSlug}
              projectId={projectId}
              canManageAutomations={canManageAutomations}
              sourcePath={sourcePath}
              pageNavigationGuardRef={pageNavigationGuardRef}
            />
            <ContentEditorIterableIngestButton
              organizationSlug={organizationSlug}
              projectId={projectId}
              canManageAutomations={canManageAutomations}
              sourcePath={sourcePath}
              pageNavigationGuardRef={pageNavigationGuardRef}
            />
            <ContentEditorLoopsIngestButton
              organizationSlug={organizationSlug}
              projectId={projectId}
              canManageAutomations={canManageAutomations}
              sourcePath={sourcePath}
              pageNavigationGuardRef={pageNavigationGuardRef}
            />
            <ContentEditorIterablePushButton
              organizationSlug={organizationSlug}
              projectId={projectId}
              canManageAutomations={canManageAutomations}
              sourcePath={sourcePath}
              pageNavigationGuardRef={pageNavigationGuardRef}
            />
            <ContentEditorLoopsPushButton
              organizationSlug={organizationSlug}
              projectId={projectId}
              canManageAutomations={canManageAutomations}
              sourcePath={sourcePath}
              pageNavigationGuardRef={pageNavigationGuardRef}
            />
            <ContentEditorHubspotIngestButton
              organizationSlug={organizationSlug}
              projectId={projectId}
              canManageAutomations={canManageAutomations}
              sourcePath={sourcePath}
              pageNavigationGuardRef={pageNavigationGuardRef}
            />
            <ContentEditorHubspotPushButton
              organizationSlug={organizationSlug}
              projectId={projectId}
              canManageAutomations={canManageAutomations}
              sourcePath={sourcePath}
              pageNavigationGuardRef={pageNavigationGuardRef}
            />
            <ContentEditorMailchimpIngestButton
              organizationSlug={organizationSlug}
              projectId={projectId}
              canManageAutomations={canManageAutomations}
              sourcePath={sourcePath}
              pageNavigationGuardRef={pageNavigationGuardRef}
            />
            <ContentEditorMailchimpPushButton
              organizationSlug={organizationSlug}
              projectId={projectId}
              canManageAutomations={canManageAutomations}
              sourcePath={sourcePath}
              pageNavigationGuardRef={pageNavigationGuardRef}
            />
            <ContentEditorGoogleDriveIngestButton
              organizationSlug={organizationSlug}
              projectId={projectId}
              canManageAutomations={canManageAutomations}
              sourcePath={sourcePath}
              pageNavigationGuardRef={pageNavigationGuardRef}
            />
            <ContentEditorGoogleDrivePushButton
              organizationSlug={organizationSlug}
              projectId={projectId}
              canManageAutomations={canManageAutomations}
              sourcePath={sourcePath}
              pageNavigationGuardRef={pageNavigationGuardRef}
            />
          </>
        ) : null
      }
      banners={
        <>
          {hideFailure.notice ? (
            <Box
              flexSize="fixed"
              paddingX={{ base: "1.5u", small: "2u", large: "3u" }}
              paddingY="1u"
            >
              {hideFailure.notice}
            </Box>
          ) : null}
          {repositoryBanner}
          {localeFallbackMessage ? (
            <Box
              flexSize="fixed"
              border="bottom"
              paddingX={{ base: "1.5u", small: "2u", large: "3u" }}
              paddingY="0.5u"
            >
              <TypographyP size="xsmall" tone="subtle">
                {localeFallbackMessage}
              </TypographyP>
            </Box>
          ) : null}
        </>
      }
    >
      <ContentEditorFileProgressSync
        organizationSlug={organizationSlug}
        projectId={projectId}
        branch={branch}
      />
      <ContentEditorLocaleProgressSync
        organizationSlug={organizationSlug}
        projectId={projectId}
        branch={branch}
      />
      <ProjectFileContentEditorWorkspace
        organizationSlug={organizationSlug}
        projectId={projectId}
        projectSource={projectQuery.data?.source}
        sourceLocale={sourceLocale}
        sourcePath={resolvedSourcePath}
        externalResourceId={allFiles ? null : resolvedExternalResourceId}
        resourceType={allFiles ? undefined : resolvedResourceType}
        targetLocale={targetLocale}
        targetLocales={workspaceTargetLocales}
        onOpenTranslationLocale={handleLocaleChange}
        highlightLocale={highlightLocale}
        repositoryScope={repositoryScope.lookupScope}
        canLookupFreshContext={repositoryScope.canLookupFreshContext}
        isRepositoryMissing={repositoryScope.isRepositoryMissing}
        initialSegmentKey={initialSegmentKey}
        initialQueueFilter={initialQueueFilter}
        initialQueueSort={initialQueueSort}
        initialSearch={initialSearch}
        initialQueueFilterQualifier={initialQueueFilterQualifier}
        initialQueueAdvanced={initialQueueAdvanced}
        sourcePathsFilter={sourcePaths}
        branch={branch}
        layout="fullscreen"
        className="min-h-0 flex-1"
        pageNavigationGuardRef={pageNavigationGuardRef}
        canWriteDictionaries={canWriteDictionaries}
        canReviewQaFindings={canReviewQaFindings}
        canImportTranslations={canImportTranslations}
      />
    </ContentEditorPageRoot>
  );
}
