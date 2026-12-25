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
import { FileLabel } from "@/components/ui/file-label";
import type { AiDisabledBy } from "@/lib/ai/ai-policy";
import { useProjectAiDisabledBy } from "@/lib/ai/use-project-ai-disabled-by";
import Link from "next/link";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { DownloadSimpleIcon, TranslateIcon, UploadSimpleIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl, type IntlShape } from "react-intl";

import type {
  ProjectFileDetailResponse,
  ProjectFileRecord,
} from "@/api/routes/project/project.schema";
import { AiFeatureAction } from "@/components/billing/ai-feature-action";
import { Badge } from "@/components/ui/badge";
import { StatusBadge } from "@/components/ui/status-badge";
import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Spinner } from "@/components/ui/spinner";
import { Text, TypographyP } from "@/components/ui/typography";
import { readApiError } from "@/lib/api-error";
import { apiClient } from "@/lib/api-client-instance";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { livePollInterval, useProjectStatusChanges } from "@/lib/harmonia/use-project-status";
import {
  isSourceFileIngestInProgress,
  sourceFileIngestPollIntervalMs,
} from "@/lib/projects/files/source-file-ingest-state";
import { formatBytes } from "@/packages/files/browsing-files/file-size-label";
import { projectFileDetailPanelMessages as messages } from "./project-file-detail-panel.messages";
import { SourceFileIngestStatus } from "./source-file-ingest-status";
import { CreateTranslationJobDialog } from "./create-translation-job-dialog";
import { ImportTranslationsDialog } from "./import-translations-dialog";
import {
  resolveFileLocaleReadiness,
  summarizeNativeLocaleReadiness,
} from "@/lib/projects/files/native-locale-readiness";
import { formatTimestamp } from "@/lib/time-zone/format-timestamp";
import { List, ListItem } from "@/components/ui/list";
import { Language, LanguageList } from "@/components/ui/language";
import { getJobStatusMessage } from "@/packages/jobs/tracking-jobs/job-status.messages";
import { JOB_STATUS_KINDS } from "@/packages/jobs/tracking-jobs/job-status";

type ProjectFileDetail = ProjectFileDetailResponse["file"];

function projectFileDetailQueryKey(
  organizationSlug: string,
  projectId: string,
  sourcePath: string,
  encodedJobId?: string | null,
) {
  return encodedJobId
    ? (["tms-provider-job-file-detail", organizationSlug, encodedJobId, sourcePath] as const)
    : (["project-file-detail", organizationSlug, projectId, sourcePath] as const);
}

function providerName(kind: string) {
  switch (kind) {
    case "crowdin":
      return "Crowdin";
    case "phrase":
      return "Phrase";
    case "lokalise":
      return "Lokalise";
    case "smartling":
      return "Smartling";
    default:
      return kind;
  }
}

function fileMetadataLine(
  byteSize: number | null,
  revision: string | null | undefined,
  uploadedAt: string,
  intl: IntlShape,
) {
  return [
    formatBytes(byteSize, intl),
    revision ? intl.formatMessage(messages.revision, { revision }) : null,
    intl.formatMessage(messages.updatedAt, {
      date: formatTimestamp(uploadedAt, intl),
    }),
  ]
    .filter(Boolean)
    .join(" · ");
}

export function ProjectFileDetailPanel({
  organizationSlug,
  projectId,
  file,
  requestedSourcePath,
  highlightLocale,
  encodedJobId,
  branch = null,
  canApproveImports = true,
}: {
  organizationSlug: string;
  projectId: string;
  file: ProjectFileRecord | null;
  requestedSourcePath: string | null;
  highlightLocale: string | null;
  encodedJobId?: string | null;
  branch?: string | null;
  canApproveImports?: boolean;
}) {
  const intl = useIntl();
  const { client: goSvcClient } = useGoSvcClient();
  const aiDisabledBy = useProjectAiDisabledBy({ organizationSlug, projectId });
  const sourcePath = file?.sourcePath ?? null;
  const externalResourceId = file?.provider?.externalResourceId ?? null;
  const loadDetailsFailed = intl.formatMessage(messages.loadDetailsFailedShort);
  const loadProjectFailed = intl.formatMessage(messages.loadProjectFailed);

  const queryClient = useQueryClient();
  const [isLive, setIsLive] = useState(false);
  const detailQueryKey = projectFileDetailQueryKey(
    organizationSlug,
    projectId,
    sourcePath ?? "",
    encodedJobId,
  );
  const isImporting = (detail: ProjectFileDetail | undefined) =>
    isSourceFileIngestInProgress(detail?.versions[0]?.ingestState ?? file?.ingestState);

  const detailQuery = useQuery({
    queryKey: detailQueryKey,
    enabled: Boolean(sourcePath),
    refetchInterval: (query) =>
      isImporting(query.state.data)
        ? livePollInterval(isLive, query, sourceFileIngestPollIntervalMs)
        : false,
    queryFn: async () => {
      if (encodedJobId) {
        const response = await apiClient.api.orgs[":organizationSlug"]["tms-provider"].jobs[
          ":encodedJobId"
        ].files.detail.$get({
          param: { organizationSlug, encodedJobId },
          query: { sourcePath: sourcePath as string },
        });

        if (!response.ok) {
          throw new Error(await readApiError(response, loadDetailsFailed));
        }

        const body = (await response.json()) as ProjectFileDetailResponse;
        return body.file;
      }

      const response = await apiClient.api.orgs[":organizationSlug"].projects[
        ":projectId"
      ].files.detail.$get({
        param: { organizationSlug, projectId },
        query: {
          sourcePath: sourcePath as string,
          ...(externalResourceId ? { externalResourceId } : {}),
        },
      });

      if (!response.ok) {
        throw new Error(await readApiError(response, loadDetailsFailed));
      }

      const body = (await response.json()) as ProjectFileDetailResponse;
      return body.file;
    },
  });

  const versionId = detailQuery.data?.versions[0]?.id;
  useProjectStatusChanges({
    projectId,
    kind: "imports",
    ids: versionId ? [versionId] : undefined,
    enabled: Boolean(sourcePath) && isImporting(detailQuery.data),
    onChange: () => void queryClient.invalidateQueries({ queryKey: detailQueryKey }),
    onLive: setIsLive,
  });

  const projectQuery = useQuery({
    queryKey: ["project", organizationSlug, projectId],
    enabled: Boolean(file && !file.provider && !encodedJobId),
    queryFn: async () => {
      try {
        const body = await goSvcClient.project.get(organizationSlug, projectId);
        return body.project;
      } catch (error) {
        throw new Error(goSvcErrorMessage(error, loadProjectFailed), { cause: error });
      }
    },
  });

  return (
    <>
      <ProjectFileDetailPanelView
        organizationSlug={organizationSlug}
        aiDisabledBy={aiDisabledBy}
        projectId={projectId}
        file={file}
        requestedSourcePath={requestedSourcePath}
        highlightLocale={highlightLocale}
        targetLocales={projectQuery.data?.targetLocales ?? []}
        sourceLocale={projectQuery.data?.sourceLocale ?? "en"}
        isLoading={detailQuery.isLoading}
        error={detailQuery.isError ? detailQuery.error : undefined}
        detail={detailQuery.data}
        branch={branch}
        canApproveImports={canApproveImports}
      />
    </>
  );
}

export function ProjectFileDetailPanelView({
  organizationSlug,
  aiDisabledBy = null,
  projectId,
  file,
  requestedSourcePath,
  highlightLocale,
  targetLocales = [],
  sourceLocale = "en",
  isLoading,
  error,
  detail,
  branch = null,
  canApproveImports = true,
}: {
  organizationSlug: string;
  /** The switch that has AI off for the project, which takes translating with AI away. */
  aiDisabledBy?: AiDisabledBy | null;
  projectId: string;
  file: ProjectFileRecord | null;
  requestedSourcePath: string | null;
  highlightLocale: string | null;
  targetLocales?: string[];
  sourceLocale?: string;
  branch?: string | null;
  canApproveImports?: boolean;
  isLoading: boolean;
  error?: unknown;
  detail?: ProjectFileDetail;
}) {
  const intl = useIntl();
  const [translateDialogOpen, setTranslateDialogOpen] = useState(false);
  const [importDialogOpen, setImportDialogOpen] = useState(false);
  const sourcePath = file?.sourcePath ?? null;

  if (!file || !sourcePath) {
    if (requestedSourcePath) {
      return (
        <Box
          display="flex"
          height="full"
          minHeight="section"
          flexDirection="column"
          alignY="center"
          alignX="center"
          spacing="1u"
          paddingX="3u"
          paddingY="5u"
          textAlign="center"
        >
          <TypographyP size="small" weight="medium" tone="content">
            <FormattedMessage {...messages.fileNotFound} />
          </TypographyP>
          <TypographyP maxWidth="24rem" font="mono" size="small" tone="subtle">
            {requestedSourcePath}
          </TypographyP>
          <TypographyP maxWidth="24rem" size="small" tone="subtle">
            <FormattedMessage {...messages.fileNotFoundDescription} />
          </TypographyP>
        </Box>
      );
    }

    return (
      <Box
        display="flex"
        height="full"
        minHeight="section"
        flexDirection="column"
        alignY="center"
        alignX="center"
        spacing="1u"
        paddingX="3u"
        paddingY="5u"
        textAlign="center"
      >
        <TypographyP size="small" weight="medium" tone="content">
          <FormattedMessage {...messages.selectFile} />
        </TypographyP>
        <TypographyP maxWidth="24rem" size="small" tone="subtle">
          <FormattedMessage {...messages.selectFileDescription} />
        </TypographyP>
      </Box>
    );
  }

  if (isLoading) {
    return (
      <Box
        display="flex"
        height="full"
        minHeight="section"
        alignY="center"
        alignX="center"
        spacing="1u"
        paddingX="3u"
        paddingY="5u"
      >
        <Spinner />
        <TypographyP size="small" tone="subtle">
          <FormattedMessage {...messages.loadingFile} />
        </TypographyP>
      </Box>
    );
  }

  if (error) {
    return (
      <Box
        display="flex"
        height="full"
        minHeight="section"
        flexDirection="column"
        alignX="center"
        spacing="1u"
        paddingX="3u"
        paddingY="5u"
      >
        <TypographyP tone="critical" size="small">
          {error instanceof Error ? error.message : intl.formatMessage(messages.loadDetailsFailed)}
        </TypographyP>
      </Box>
    );
  }

  const latestVersion = detail?.versions[0];
  const displayByteSize = latestVersion?.byteSize ?? file.byteSize;
  const provider = file.provider;
  const ingestState = latestVersion?.ingestState ?? file.ingestState;
  const ingestError = latestVersion?.ingestError ?? file.ingestError;

  const jobsByLocale = detail?.jobsByLocale ?? [];
  const orderedJobsByLocale = highlightLocale
    ? [
        ...jobsByLocale.filter((group) => group.locale === highlightLocale),
        ...jobsByLocale.filter((group) => group.locale !== highlightLocale),
      ]
    : jobsByLocale;
  const localeReadiness = resolveFileLocaleReadiness(file);
  const readinessSummary = summarizeNativeLocaleReadiness(localeReadiness, targetLocales.length);
  const downloadableLocales = targetLocales;

  function downloadTranslation(locale: string) {
    if (!sourcePath) return;
    const params = new URLSearchParams({ sourcePath, locale });
    const href = `/api/orgs/${encodeURIComponent(organizationSlug)}/projects/${encodeURIComponent(projectId)}/files/translations/download?${params.toString()}`;
    window.open(href, "_blank", "noopener,noreferrer");
  }

  return (
    <Box
      display="flex"
      minHeight="0"
      flexDirection="column"
      spacing="3u"
      paddingX="2u"
      paddingY="2u"
    >
      <CreateTranslationJobDialog
        open={translateDialogOpen}
        onOpenChange={setTranslateDialogOpen}
        organizationSlug={organizationSlug}
        projectId={projectId}
        file={file}
        sourceLocale={sourceLocale}
        targetLocales={targetLocales}
        branch={branch}
      />
      {!provider ? (
        <ImportTranslationsDialog
          open={importDialogOpen}
          onOpenChange={setImportDialogOpen}
          organizationSlug={organizationSlug}
          projectId={projectId}
          sourcePaths={[sourcePath]}
          initialSourcePath={sourcePath}
          targetLocales={targetLocales}
          branch={branch}
          canApprove={canApproveImports}
        />
      ) : null}
      <Box
        tagName="header"
        display="flex"
        flexDirection="column"
        spacing="1u"
        border="bottom"
        paddingBottom="2u"
      >
        <FileLabel path={sourcePath} format={provider?.format} />
        <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false}>
          {provider ? (
            <Badge variant="outline" size="sm">
              {providerName(provider.kind)}
            </Badge>
          ) : file.latestJob ? (
            <Badge variant="outline" size="sm">
              <FormattedMessage
                {...messages.latestJob}
                values={{ status: intl.formatMessage(getJobStatusMessage(file.latestJob.status)) }}
              />
            </Badge>
          ) : (
            <Badge variant="outline" size="sm">
              <FormattedMessage {...messages.uploaded} />
            </Badge>
          )}
          <TypographyP size="xsmall" tone="subtle">
            {fileMetadataLine(displayByteSize, latestVersion?.revision, file.uploadedAt, intl)}
          </TypographyP>
        </Row>
        {latestVersion?.sourceHash ? (
          <TypographyP font="mono" size="xsmall" tone="subtle">
            <FormattedMessage {...messages.hash} values={{ hash: latestVersion.sourceHash }} />
          </TypographyP>
        ) : null}
        {!provider ? (
          <SourceFileIngestStatus ingestState={ingestState} ingestError={ingestError} />
        ) : null}
        {provider ? (
          <Box paddingTop="0.5u">
            <Row spacing="2u" spacingY="0.5u" wrap="wrap" constrainChildren={false}>
              {provider.format ? (
                <TypographyP size="xsmall" tone="subtle">
                  <FormattedMessage {...messages.format} values={{ format: provider.format }} />
                </TypographyP>
              ) : null}
              {provider.sourceLocale ? (
                <TypographyP size="xsmall" tone="subtle">
                  <FormattedMessage
                    {...messages.sourceLocale}
                    values={{ locale: <Language locale={provider.sourceLocale} show="name" /> }}
                  />
                </TypographyP>
              ) : null}
              {provider.targetLocales.length > 0 ? (
                <TypographyP size="xsmall" tone="subtle">
                  <FormattedMessage
                    {...messages.targets}
                    values={{ locales: <LanguageList locales={provider.targetLocales} /> }}
                  />
                </TypographyP>
              ) : null}
            </Row>
          </Box>
        ) : null}
        {!provider && readinessSummary ? (
          <TypographyP size="xsmall" tone="subtle">
            {readinessSummary}
          </TypographyP>
        ) : null}
        {!provider ? (
          <Box display="flex" flexWrap="wrap" spacing="1u" paddingTop="0.5u">
            <AiFeatureAction
              organizationSlug={organizationSlug}
              projectAiDisabledBy={aiDisabledBy}
              size="sm"
            >
              <Button type="button" size="sm" onClick={() => setTranslateDialogOpen(true)}>
                <TranslateIcon />
                <FormattedMessage {...messages.translateWithAgent} />
              </Button>
            </AiFeatureAction>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setImportDialogOpen(true)}
            >
              <UploadSimpleIcon />
              <FormattedMessage {...messages.importTranslations} />
            </Button>
            {downloadableLocales.length > 0
              ? downloadableLocales.map((locale) => (
                  <Button
                    key={locale}
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => downloadTranslation(locale)}
                  >
                    <DownloadSimpleIcon />
                    <FormattedMessage
                      {...messages.downloadLocale}
                      values={{ locale: <Language locale={locale} show="code" /> }}
                    />
                  </Button>
                ))
              : null}
          </Box>
        ) : null}
      </Box>

      {orderedJobsByLocale.length > 0 ? (
        <Rows tagName="section" spacing="2u">
          <TypographyP size="xsmall" weight="medium" tone="subtle" capitalization="uppercase">
            <FormattedMessage {...messages.jobsByLocale} />
          </TypographyP>
          <Rows spacing="1u">
            {orderedJobsByLocale.map((group) => (
              <Box
                key={group.locale}
                border="standard"
                borderRadius="standard"
                padding="1.5u"
                borderTone={highlightLocale === group.locale ? "primary" : "standard"}
                background={highlightLocale === group.locale ? "primary" : "canvas"}
              >
                <Box paddingBottom="1u">
                  <TypographyP size="small" weight="medium" tone="content">
                    <Language locale={group.locale} />
                  </TypographyP>
                </Box>
                <List spacing="1u">
                  {group.jobs.map((job) => (
                    <ListItem key={job.id}>
                      <Link
                        href={`/org/${organizationSlug}/projects/${encodeURIComponent(projectId)}/jobs/${encodeURIComponent(job.id)}`}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-md px-2 py-1.5 text-sm transition-colors hover:bg-accent-muted"
                      >
                        <Text tagName="span" font="mono" size="xsmall" tone="content">
                          {job.id}
                        </Text>
                        <StatusBadge status={JOB_STATUS_KINDS[job.status]} size="sm">
                          {intl.formatMessage(getJobStatusMessage(job.status))}
                        </StatusBadge>
                      </Link>
                    </ListItem>
                  ))}
                </List>
              </Box>
            ))}
          </Rows>
        </Rows>
      ) : null}
    </Box>
  );
}
