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
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";

import Link from "next/link";

import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Spinner } from "@/components/ui/spinner";
import { isInternalStorageFilename } from "@/lib/projects/jobs/native-job-source-file-display";
import { TypographyP } from "@/components/ui/typography";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { supportsProviderContentEditorFile } from "@/lib/providers/capabilities/provider-content-editor-capabilities";

import { ProjectPageShell, useProjectPageQuery } from "../../../../_components/project-page-shell";
import { useContentEditorRepositoryScope } from "./use-content-editor-repository-scope";
import { selectJobContentEditorTargetLocale } from "./job-content-editor-target-locale";
import { resolveDefaultJobContentEditorFileReference } from "./job-content-editor-default-file";
import {
  loadJobContentEditorJobSourceFiles,
  loadJobContentEditorProviderJobFiles,
  loadJobContentEditorSelectableTargetLocales,
  loadJobContentEditorTargetFile,
} from "./load-job-content-editor-files";
import { sortJobContentEditorProviderFiles } from "./select-job-content-editor-repository";
import { jobCatPageContentMessages } from "./job-content-editor-page-content.messages";
import { useJobNameInPath } from "./use-job-name-in-path";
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
import {
  isServerQueueFilter,
  type ContentEditorQueueFilter,
  type ContentEditorQueueSort,
} from "@/packages/content-editor/filtering-strings/queue-filter";
import type { ContentEditorAdvancedQueueFilter } from "@/lib/projects/content-editor/content-editor-advanced-queue-filter";
import {
  jobContentEditorQueueFilterParam,
  jobCatSearchParam,
} from "@/lib/projects/job-content-editor-routing";
import {
  buildCatNavigationSearchParams,
  contentEditorWorkspaceQueueSortParam,
} from "@/lib/projects/content-editor/content-editor-workspace-query-params";
import {
  CONTENT_EDITOR_ALL_FILES_SOURCE_PATH,
  isContentEditorAllFilesSourcePath,
  serializeCatSourcePathsFilter,
} from "@/lib/projects/content-editor-all-files";

function projectJobContentEditorTargetFileQueryKey(
  organizationSlug: string,
  projectId: string,
  jobId: string,
  sourcePath: string | null,
  storedFileId: string | null,
) {
  return [
    "project-job-content-editor-target-file",
    organizationSlug,
    projectId,
    jobId,
    sourcePath,
    storedFileId,
  ] as const;
}

function projectJobContentEditorDefaultFileQueryKey(
  organizationSlug: string,
  projectId: string,
  jobId: string,
  targetLocale: string | null,
) {
  return [
    "project-job-content-editor-default-file",
    organizationSlug,
    projectId,
    jobId,
    targetLocale,
  ] as const;
}

function projectJobContentEditorSelectableLocalesQueryKey(
  organizationSlug: string,
  projectId: string,
  jobId: string,
) {
  return [
    "project-job-content-editor-selectable-locales",
    organizationSlug,
    projectId,
    jobId,
  ] as const;
}

function projectJobContentEditorProviderFilesQueryKey(
  organizationSlug: string,
  projectId: string,
  jobId: string,
) {
  return ["project-job-content-editor-provider-files", organizationSlug, projectId, jobId] as const;
}

function stringsPageHref(input: {
  organizationSlug: string;
  projectId: string;
  jobId: string;
  sourcePath?: string;
  storedFileId?: string;
  sourcePaths?: readonly string[];
  targetLocale: string;
  segment?: string | null;
  queueFilter?: ContentEditorQueueFilter;
  queueSort?: ContentEditorQueueSort;
  search?: string | null;
}) {
  const params = new URLSearchParams({
    targetLocale: input.targetLocale,
  });

  if (input.sourcePath) {
    params.set("sourcePath", input.sourcePath);
  }

  if (input.storedFileId) {
    params.set("storedFileId", input.storedFileId);
  }

  if (input.sourcePaths && input.sourcePaths.length > 0) {
    params.set("sourcePaths", serializeCatSourcePathsFilter(input.sourcePaths));
  }

  if (input.segment) {
    params.set("segment", input.segment);
  }

  if (input.queueFilter && isServerQueueFilter(input.queueFilter) && input.queueFilter !== "all") {
    params.set(jobContentEditorQueueFilterParam, input.queueFilter);
  }

  if (input.queueSort && input.queueSort !== "file_order") {
    params.set(contentEditorWorkspaceQueueSortParam, input.queueSort);
  }

  if (input.search?.trim()) {
    params.set(jobCatSearchParam, input.search.trim());
  }

  return `/org/${input.organizationSlug}/projects/${encodeURIComponent(input.projectId)}/jobs/${encodeURIComponent(input.jobId)}/strings?${params.toString()}`;
}

export function JobContentEditorPageContent({
  organizationSlug,
  projectId,
  jobId,
  sourcePath,
  storedFileId = null,
  sourcePaths = null,
  targetLocale,
  initialSegmentKey = null,
  initialQueueFilter = "untranslated",
  initialQueueSort = "file_order",
  initialSearch = "",
  initialQueueFilterQualifier,
  initialQueueAdvanced,
  contentEditorAllFilesEnabled = false,
  canWriteDictionaries = false,
  canImportTranslations = false,
  canManageAutomations = false,
}: {
  organizationSlug: string;
  projectId: string;
  jobId: string;
  sourcePath: string | null;
  storedFileId?: string | null;
  sourcePaths?: string | null;
  targetLocale: string | null;
  initialSegmentKey?: string | null;
  initialQueueFilter?: ContentEditorQueueFilter;
  initialQueueSort?: ContentEditorQueueSort;
  initialSearch?: string;
  initialQueueFilterQualifier?: string;
  initialQueueAdvanced?: ContentEditorAdvancedQueueFilter;
  contentEditorAllFilesEnabled?: boolean;
  canWriteDictionaries?: boolean;
  /** Whether the role may import a bilingual file. */
  canImportTranslations?: boolean;
  canManageAutomations?: boolean;
}) {
  const intl = useIntl();
  const router = useRouter();
  const { client: goSvcClient } = useGoSvcClient();
  const pageNavigationGuardRef = useRef<ContentEditorPageNavigationGuardRef["current"]>(null);
  const taskHref = `/org/${organizationSlug}/projects/${encodeURIComponent(projectId)}/jobs/${encodeURIComponent(jobId)}`;
  useJobNameInPath({ organizationSlug, jobId });
  const intercomPushHeaderTrailing = canManageAutomations ? (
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
  ) : null;
  const canUseAllFiles = contentEditorAllFilesEnabled;
  const requestedAllFiles = isContentEditorAllFilesSourcePath(sourcePath) && Boolean(sourcePath);
  const allFiles = canUseAllFiles && requestedAllFiles;
  const hasFileReference = Boolean((sourcePath && !requestedAllFiles) || storedFileId) || allFiles;
  const isNativeJob = Boolean(storedFileId) && !allFiles;
  const didAutoSelectDefaultFileRef = useRef(false);
  const defaultFileQuery = useQuery({
    queryKey: projectJobContentEditorDefaultFileQueryKey(
      organizationSlug,
      projectId,
      jobId,
      targetLocale,
    ),
    enabled: !hasFileReference || allFiles,
    queryFn: async () => {
      const files = await loadJobContentEditorJobSourceFiles({
        goSvcClient,
        organizationSlug,
        projectId,
        jobId,
        targetLocale,
      });

      return {
        files,
        reference: resolveDefaultJobContentEditorFileReference(files, targetLocale),
      };
    },
  });
  const projectQuery = useProjectPageQuery(organizationSlug, projectId, {
    enabled: hasFileReference,
  });
  // allFiles uses projectQuery + job file lists
  const targetFileQuery = useQuery({
    queryKey: projectJobContentEditorTargetFileQueryKey(
      organizationSlug,
      projectId,
      jobId,
      sourcePath,
      storedFileId,
    ),
    enabled: hasFileReference && !allFiles,
    queryFn: () =>
      loadJobContentEditorTargetFile({
        goSvcClient,
        organizationSlug,
        projectId,
        jobId,
        sourcePath,
        storedFileId,
      }),
  });

  const providerFilesQuery = useQuery({
    queryKey: projectJobContentEditorProviderFilesQueryKey(organizationSlug, projectId, jobId),
    enabled: (hasFileReference && !isNativeJob) || allFiles,
    queryFn: () =>
      loadJobContentEditorProviderJobFiles({
        goSvcClient,
        organizationSlug,
        projectId,
        jobId,
        targetLocale,
      }),
  });

  const jobLocalesQuery = useQuery({
    queryKey: projectJobContentEditorSelectableLocalesQueryKey(organizationSlug, projectId, jobId),
    enabled: hasFileReference || allFiles,
    queryFn: () =>
      loadJobContentEditorSelectableTargetLocales({
        goSvcClient,
        organizationSlug,
        projectId,
        jobId,
      }),
  });

  const providerFiles = useMemo(
    () =>
      sortJobContentEditorProviderFiles(providerFilesQuery.data ?? []).filter(
        (file) => file.provider && supportsProviderContentEditorFile(file),
      ),
    [providerFilesQuery.data],
  );

  const selectedFile = targetFileQuery.data?.status === "found" ? targetFileQuery.data.file : null;
  const selectedBranch =
    targetFileQuery.data?.status === "found" ? (targetFileQuery.data.branch ?? null) : null;
  const isNativeFile = isNativeJob || Boolean(selectedFile && !selectedFile.provider);

  const repositoryPreferencePath = allFiles
    ? CONTENT_EDITOR_ALL_FILES_SOURCE_PATH
    : selectedFile?.sourcePath;
  const repositoryScope = useContentEditorRepositoryScope({
    organizationSlug,
    projectId,
    enabled: hasFileReference,
    preferencePath: repositoryPreferencePath ?? null,
  });

  const handleRepositoryChange = (nextValue: string, destinationSourcePath?: string) => {
    repositoryScope.chooseRepository(
      nextValue,
      destinationSourcePath ??
        (allFiles ? CONTENT_EDITOR_ALL_FILES_SOURCE_PATH : (sourcePath ?? undefined)),
    );
  };

  const repositoryBanner = repositoryScope.isError ? (
    <Box
      flexSize="fixed"
      border="bottom"
      paddingX={{ base: "1.5u", small: "2u", large: "3u" }}
      paddingY="0.5u"
    >
      <TypographyP size="xsmall" tone="subtle">
        <FormattedMessage {...jobCatPageContentMessages.repositoriesLoadFailed} />
      </TypographyP>
    </Box>
  ) : null;

  const jobTargetLocales = jobLocalesQuery.data ?? [];
  const activeTargetLocale = selectJobContentEditorTargetLocale({
    requestedTargetLocale: targetLocale,
    providerTargetLocales:
      jobTargetLocales.length > 0 ? jobTargetLocales : targetLocale ? [targetLocale] : [],
  });

  const handleLocaleChange = (nextLocale: string) => {
    if (!nextLocale || nextLocale === activeTargetLocale) {
      return;
    }

    const navigate = () => {
      const params = buildCatNavigationSearchParams(window.location.search, {
        targetLocale: nextLocale,
      });
      router.push(
        `/org/${organizationSlug}/projects/${encodeURIComponent(projectId)}/jobs/${encodeURIComponent(jobId)}/strings?${params.toString()}`,
      );
    };

    attemptCatPageNavigation(pageNavigationGuardRef, navigate);
  };

  const navigateToAllFiles = (nextSourcePaths: string[], nextTargetLocale: string) => {
    attemptCatPageNavigation(pageNavigationGuardRef, () => {
      const params = buildCatNavigationSearchParams(window.location.search, {
        sourcePath: CONTENT_EDITOR_ALL_FILES_SOURCE_PATH,
        sourcePaths: serializeCatSourcePathsFilter(nextSourcePaths),
        targetLocale: nextTargetLocale,
        storedFileId: null,
        segment: null,
      });
      router.push(
        `/org/${organizationSlug}/projects/${encodeURIComponent(projectId)}/jobs/${encodeURIComponent(jobId)}/strings?${params.toString()}`,
      );
    });
  };

  useEffect(() => {
    if (
      hasFileReference ||
      didAutoSelectDefaultFileRef.current ||
      !defaultFileQuery.data?.reference
    ) {
      return;
    }

    didAutoSelectDefaultFileRef.current = true;
    const jobSourcePaths = defaultFileQuery.data.files
      .map((file) => file.sourcePath)
      .filter((path): path is string => Boolean(path?.trim()));
    const reference = defaultFileQuery.data.reference;

    if (canUseAllFiles) {
      router.replace(
        stringsPageHref({
          organizationSlug,
          projectId,
          jobId,
          sourcePath: CONTENT_EDITOR_ALL_FILES_SOURCE_PATH,
          sourcePaths: jobSourcePaths,
          targetLocale: reference.targetLocale,
          segment: initialSegmentKey,
          queueFilter: initialQueueFilter,
          queueSort: initialQueueSort,
        }),
      );
      return;
    }

    router.replace(
      stringsPageHref({
        organizationSlug,
        projectId,
        jobId,
        sourcePath: reference.sourcePath ?? undefined,
        storedFileId: reference.storedFileId ?? undefined,
        targetLocale: reference.targetLocale,
        segment: initialSegmentKey,
        queueFilter: initialQueueFilter,
        queueSort: initialQueueSort,
      }),
    );
  }, [
    canUseAllFiles,
    defaultFileQuery.data,
    hasFileReference,
    initialSegmentKey,
    initialQueueFilter,
    initialQueueSort,
    jobId,
    organizationSlug,
    projectId,
    router,
  ]);

  if (!hasFileReference) {
    if (defaultFileQuery.isLoading) {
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
              <FormattedMessage {...jobCatPageContentMessages.loadingWorkspace} />
            </TypographyP>
          </Box>
        </ProjectPageShell>
      );
    }

    if (defaultFileQuery.isError) {
      return (
        <ProjectPageShell>
          <Box borderRadius="medium" border="standard" background="surface" padding="2u">
            <TypographyP tone="critical" size="small">
              {defaultFileQuery.error instanceof Error
                ? defaultFileQuery.error.message
                : intl.formatMessage(jobCatPageContentMessages.unableToLoadTaskFiles)}
            </TypographyP>
          </Box>
        </ProjectPageShell>
      );
    }

    if (!defaultFileQuery.data?.reference) {
      const hasSourceFiles = (defaultFileQuery.data?.files.length ?? 0) > 0;
      const emptyStateMessage =
        hasSourceFiles && !targetLocale
          ? intl.formatMessage(jobCatPageContentMessages.noTargetLocaleSpecified)
          : intl.formatMessage(jobCatPageContentMessages.noSourceFileLinked);

      return (
        <ProjectPageShell>
          <Box borderRadius="medium" border="standard" background="surface" padding="2u">
            <TypographyP size="small" tone="subtle">
              {emptyStateMessage}
            </TypographyP>
          </Box>
        </ProjectPageShell>
      );
    }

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
            <FormattedMessage {...jobCatPageContentMessages.openingWorkspace} />
          </TypographyP>
        </Box>
      </ProjectPageShell>
    );
  }

  if (allFiles) {
    const defaultJobFiles = defaultFileQuery.data?.files ?? [];
    const jobFiles =
      providerFiles.length > 0
        ? providerFiles
        : defaultJobFiles.filter((file) => Boolean(file.storedFileId || file.provider));
    const jobSourcePaths =
      sourcePaths
        ?.split(",")
        .map((value) => value.trim())
        .filter(Boolean) ??
      jobFiles
        .map((file) => file.sourcePath)
        .filter((path): path is string => Boolean(path?.trim()));
    const selectedTargetLocale = activeTargetLocale ?? targetLocale;

    if (
      projectQuery.isLoading ||
      defaultFileQuery.isLoading ||
      (!isNativeJob && providerFilesQuery.isLoading && !providerFilesQuery.data) ||
      (!selectedTargetLocale && jobLocalesQuery.isLoading)
    ) {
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
              <FormattedMessage {...jobCatPageContentMessages.loadingWorkspace} />
            </TypographyP>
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
              <FormattedMessage {...jobCatPageContentMessages.projectMissingSourceLocale} />
            </TypographyP>
          </Box>
        </ProjectPageShell>
      );
    }

    if (!sourceLocale || !selectedTargetLocale) {
      return (
        <ProjectPageShell>
          <Box borderRadius="medium" border="standard" background="surface" padding="2u">
            <TypographyP size="small" tone="subtle">
              {!sourceLocale ? (
                <FormattedMessage {...jobCatPageContentMessages.loadingWorkspace} />
              ) : (
                <FormattedMessage {...jobCatPageContentMessages.noTargetLocaleForTask} />
              )}
            </TypographyP>
          </Box>
        </ProjectPageShell>
      );
    }

    const handleAllFilesLocaleChange = (nextLocale: string) => {
      if (!nextLocale || nextLocale === selectedTargetLocale) {
        return;
      }
      attemptCatPageNavigation(pageNavigationGuardRef, () => {
        const params = buildCatNavigationSearchParams(window.location.search, {
          targetLocale: nextLocale,
          sourcePath: CONTENT_EDITOR_ALL_FILES_SOURCE_PATH,
          sourcePaths: serializeCatSourcePathsFilter(jobSourcePaths),
          storedFileId: null,
        });
        router.push(
          `/org/${organizationSlug}/projects/${encodeURIComponent(projectId)}/jobs/${encodeURIComponent(jobId)}/strings?${params.toString()}`,
        );
      });
    };

    const handleJobFileChange = (nextSourcePath: string | null) => {
      if (!nextSourcePath) {
        return;
      }
      attemptCatPageNavigation(pageNavigationGuardRef, () => {
        const params = buildCatNavigationSearchParams(window.location.search, {
          sourcePath: nextSourcePath,
          targetLocale: selectedTargetLocale,
          storedFileId: null,
          sourcePaths: null,
          segment: null,
        });
        router.push(
          `/org/${organizationSlug}/projects/${encodeURIComponent(projectId)}/jobs/${encodeURIComponent(jobId)}/strings?${params.toString()}`,
        );
      });
    };

    const handleJobSelectAllFiles = () => {
      navigateToAllFiles(jobSourcePaths, selectedTargetLocale);
    };

    return (
      <ContentEditorPageRoot
        initialState={createContentEditorLoadingWorkspaceState({
          sourcePath: CONTENT_EDITOR_ALL_FILES_SOURCE_PATH,
          sourceLocale,
          targetLocale: selectedTargetLocale,
        })}
        initialQueueFilter={initialQueueFilter}
        initialQueueSort={initialQueueSort}
        initialSearch={initialSearch}
        chrome={{
          files: jobFiles,
          selectedSourcePath: null,
          allFiles: true,
          canUseAllFiles,
          targetLocale: selectedTargetLocale,
          targetLocales: jobTargetLocales,
          repositoryFullNames: repositoryScope.selectValues,
          selectedRepositoryFullName: repositoryScope.selectedValue,
          activitySourcePath: CONTENT_EDITOR_ALL_FILES_SOURCE_PATH,
          organizationSlug,
          projectId,
          showFileSidebar: true,
        }}
        back={{ to: "job", href: taskHref }}
        actions={{
          onSelectFile: handleJobFileChange,
          onSelectAllFiles: canUseAllFiles ? handleJobSelectAllFiles : undefined,
          onLocaleChange: handleAllFilesLocaleChange,
          onRepositoryChange: handleRepositoryChange,
        }}
        headerTrailing={intercomPushHeaderTrailing}
        banners={repositoryBanner}
      >
        <ProjectFileContentEditorWorkspace
          organizationSlug={organizationSlug}
          projectId={projectId}
          projectSource={projectQuery.data?.source}
          sourceLocale={sourceLocale}
          sourcePath={CONTENT_EDITOR_ALL_FILES_SOURCE_PATH}
          targetLocale={selectedTargetLocale}
          highlightLocale={selectedTargetLocale}
          repositoryScope={repositoryScope.lookupScope}
          canLookupFreshContext={repositoryScope.canLookupFreshContext}
          isRepositoryMissing={repositoryScope.isRepositoryMissing}
          initialSegmentKey={initialSegmentKey}
          initialQueueFilter={initialQueueFilter}
          initialQueueSort={initialQueueSort}
          initialSearch={initialSearch}
          initialQueueFilterQualifier={initialQueueFilterQualifier}
          initialQueueAdvanced={initialQueueAdvanced}
          jobId={jobId}
          sourcePathsFilter={serializeCatSourcePathsFilter(jobSourcePaths)}
          layout="fullscreen"
          className="min-h-0 flex-1"
          pageNavigationGuardRef={pageNavigationGuardRef}
          canWriteDictionaries={canWriteDictionaries}
          canImportTranslations={canImportTranslations}
        />
      </ContentEditorPageRoot>
    );
  }

  if (targetFileQuery.isLoading || projectQuery.isLoading) {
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
            <FormattedMessage {...jobCatPageContentMessages.loadingWorkspace} />
          </TypographyP>
        </Box>
      </ProjectPageShell>
    );
  }

  if (targetFileQuery.isError || projectQuery.isLoadingError) {
    return (
      <ProjectPageShell>
        <Box borderRadius="medium" border="standard" background="surface" padding="2u">
          <TypographyP tone="critical" size="small">
            {projectQuery.isLoadingError && projectQuery.error instanceof Error
              ? projectQuery.error.message
              : targetFileQuery.error instanceof Error
                ? targetFileQuery.error.message
                : intl.formatMessage(jobCatPageContentMessages.unableToLoadTaskFiles)}
          </TypographyP>
        </Box>
      </ProjectPageShell>
    );
  }

  if (targetFileQuery.data?.status === "list_truncated") {
    return (
      <ProjectPageShell>
        <Box borderRadius="medium" border="standard" background="surface" padding="2u">
          <TypographyP size="small" tone="subtle">
            <FormattedMessage
              {...jobCatPageContentMessages.listTruncated}
              values={{ fetchedCount: targetFileQuery.data.fetchedCount }}
            />
          </TypographyP>
          <BackToJobButton href={taskHref} />
        </Box>
      </ProjectPageShell>
    );
  }

  if (!selectedFile) {
    // Name the file only by a name people know, never by its storage id.
    const missingFileName = readableJobFileName(
      (targetFileQuery.data?.status === "not_found" ? targetFileQuery.data.filename : null) ??
        sourcePath,
    );
    return (
      <ProjectPageShell>
        <Box borderRadius="medium" border="standard" background="surface" padding="2u">
          {missingFileName ? (
            <Box paddingBottom="1u">
              <TypographyP breakBehavior="anywhere" size="small" tone="content">
                {missingFileName}
              </TypographyP>
            </Box>
          ) : null}
          <TypographyP size="small" tone="subtle">
            <FormattedMessage {...jobCatPageContentMessages.sourceFileNoLongerLinked} />
          </TypographyP>
          <BackToJobButton href={taskHref} />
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
            <FormattedMessage {...jobCatPageContentMessages.projectMissingSourceLocale} />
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
            <FormattedMessage {...jobCatPageContentMessages.loadingWorkspace} />
          </TypographyP>
        </Box>
      </ProjectPageShell>
    );
  }

  if (isNativeFile) {
    if (!activeTargetLocale) {
      return (
        <ProjectPageShell>
          <Box borderRadius="medium" border="standard" background="surface" padding="2u">
            <TypographyP size="small" tone="subtle">
              <FormattedMessage {...jobCatPageContentMessages.noTargetLocaleForTaskFile} />
            </TypographyP>
          </Box>
        </ProjectPageShell>
      );
    }

    return (
      <ContentEditorPageRoot
        initialState={createContentEditorLoadingWorkspaceState({
          sourcePath: selectedFile.sourcePath,
          sourceLocale,
          targetLocale: activeTargetLocale,
        })}
        initialQueueFilter={initialQueueFilter}
        initialQueueSort={initialQueueSort}
        initialSearch={initialSearch}
        chrome={{
          files: [selectedFile],
          selectedSourcePath: selectedFile.sourcePath,
          allFiles: false,
          canUseAllFiles: false,
          targetLocale: activeTargetLocale,
          targetLocales: jobTargetLocales,
          repositoryFullNames: repositoryScope.selectValues,
          selectedRepositoryFullName: repositoryScope.selectedValue,
          activitySourcePath: selectedFile.sourcePath,
          organizationSlug,
          projectId,
          showFileSidebar: true,
        }}
        back={{ to: "job", href: taskHref }}
        actions={{
          onSelectFile: () => undefined,
          onLocaleChange: handleLocaleChange,
          onRepositoryChange: handleRepositoryChange,
        }}
        headerTrailing={intercomPushHeaderTrailing}
        banners={repositoryBanner}
      >
        <ProjectFileContentEditorWorkspace
          organizationSlug={organizationSlug}
          projectId={projectId}
          projectSource={projectQuery.data?.source}
          sourceLocale={sourceLocale}
          sourcePath={selectedFile.sourcePath}
          branch={selectedBranch}
          targetLocale={activeTargetLocale}
          highlightLocale={activeTargetLocale}
          repositoryScope={repositoryScope.lookupScope}
          canLookupFreshContext={repositoryScope.canLookupFreshContext}
          isRepositoryMissing={repositoryScope.isRepositoryMissing}
          initialSegmentKey={initialSegmentKey}
          initialQueueFilter={initialQueueFilter}
          initialQueueSort={initialQueueSort}
          initialSearch={initialSearch}
          initialQueueFilterQualifier={initialQueueFilterQualifier}
          initialQueueAdvanced={initialQueueAdvanced}
          jobId={jobId}
          layout="fullscreen"
          className="min-h-0 flex-1"
          pageNavigationGuardRef={pageNavigationGuardRef}
          canWriteDictionaries={canWriteDictionaries}
          canImportTranslations={canImportTranslations}
        />
      </ContentEditorPageRoot>
    );
  }

  if (!supportsProviderContentEditorFile(selectedFile) || !selectedFile.provider) {
    return (
      <ProjectPageShell>
        <Box borderRadius="medium" border="standard" background="surface" padding="2u">
          <TypographyP size="small" tone="subtle">
            <FormattedMessage {...jobCatPageContentMessages.stringEditingUnsupported} />
          </TypographyP>
        </Box>
      </ProjectPageShell>
    );
  }

  const selectedTargetLocale = activeTargetLocale;

  if (!selectedTargetLocale) {
    return (
      <ProjectPageShell>
        <Box borderRadius="medium" border="standard" background="surface" padding="2u">
          <TypographyP size="small" tone="subtle">
            <FormattedMessage {...jobCatPageContentMessages.noTargetLocaleForProviderFile} />
          </TypographyP>
        </Box>
      </ProjectPageShell>
    );
  }

  const handleFileChange = (nextSourcePath: string | null) => {
    if (!nextSourcePath) {
      return;
    }

    const nextFile = providerFiles.find((file) => file.sourcePath === nextSourcePath);
    if (!nextFile?.provider) {
      return;
    }

    const nextTargetLocale = selectJobContentEditorTargetLocale({
      requestedTargetLocale: targetLocale,
      providerTargetLocales:
        jobTargetLocales.length > 0 ? jobTargetLocales : targetLocale ? [targetLocale] : [],
    });

    if (!nextTargetLocale) {
      return;
    }

    attemptCatPageNavigation(pageNavigationGuardRef, () => {
      const params = buildCatNavigationSearchParams(window.location.search, {
        sourcePath: nextSourcePath,
        targetLocale: nextTargetLocale,
        storedFileId: null,
        sourcePaths: null,
        segment: null,
      });
      router.push(
        `/org/${organizationSlug}/projects/${encodeURIComponent(projectId)}/jobs/${encodeURIComponent(jobId)}/strings?${params.toString()}`,
      );
    });
  };

  return (
    <ContentEditorPageRoot
      initialState={createContentEditorLoadingWorkspaceState({
        sourcePath: selectedFile.sourcePath,
        sourceLocale,
        targetLocale: selectedTargetLocale,
      })}
      initialQueueFilter={initialQueueFilter}
      initialQueueSort={initialQueueSort}
      initialSearch={initialSearch}
      chrome={{
        files: providerFiles,
        selectedSourcePath: selectedFile.sourcePath,
        allFiles: false,
        canUseAllFiles,
        targetLocale: selectedTargetLocale,
        targetLocales: jobTargetLocales,
        repositoryFullNames: repositoryScope.selectValues,
        selectedRepositoryFullName: repositoryScope.selectedValue,
        activitySourcePath: selectedFile.sourcePath,
        organizationSlug,
        projectId,
        showFileSidebar: true,
      }}
      back={{ to: "job", href: taskHref }}
      actions={{
        onSelectFile: handleFileChange,
        onSelectAllFiles: canUseAllFiles
          ? () =>
              navigateToAllFiles(
                providerFiles.map((file) => file.sourcePath),
                selectedTargetLocale,
              )
          : undefined,
        onLocaleChange: handleLocaleChange,
        onRepositoryChange: handleRepositoryChange,
      }}
      headerTrailing={intercomPushHeaderTrailing}
      banners={repositoryBanner}
    >
      <ProjectFileContentEditorWorkspace
        organizationSlug={organizationSlug}
        projectId={projectId}
        projectSource={projectQuery.data?.source}
        sourceLocale={sourceLocale}
        sourcePath={selectedFile.sourcePath}
        externalResourceId={selectedFile.provider.externalResourceId}
        resourceType={selectedFile.provider.resourceType}
        targetLocale={selectedTargetLocale}
        repositoryScope={repositoryScope.lookupScope}
        canLookupFreshContext={repositoryScope.canLookupFreshContext}
        isRepositoryMissing={repositoryScope.isRepositoryMissing}
        initialSegmentKey={initialSegmentKey}
        initialQueueFilter={initialQueueFilter}
        initialQueueSort={initialQueueSort}
        initialSearch={initialSearch}
        initialQueueFilterQualifier={initialQueueFilterQualifier}
        initialQueueAdvanced={initialQueueAdvanced}
        layout="fullscreen"
        className="min-h-0 flex-1"
        pageNavigationGuardRef={pageNavigationGuardRef}
        canWriteDictionaries={canWriteDictionaries}
        canImportTranslations={canImportTranslations}
      />
    </ContentEditorPageRoot>
  );
}

function readableJobFileName(name: string | null | undefined) {
  const trimmed = name?.trim();
  if (!trimmed || trimmed === "file" || isInternalStorageFilename(trimmed)) {
    return null;
  }
  return trimmed;
}

function BackToJobButton({ href }: { href: string }) {
  return (
    <Box paddingTop="2u">
      <Button variant="outline" size="sm" render={<Link href={href} />}>
        <FormattedMessage {...jobCatPageContentMessages.backToJob} />
      </Button>
    </Box>
  );
}
