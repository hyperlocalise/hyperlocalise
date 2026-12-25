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
import { useQueries, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { Box } from "@/components/ui/layout/box";
import { LoadError } from "@/components/ui/load-error";
import { PageHeader } from "@/components/ui/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { apiClient } from "@/lib/api-client-instance";
import { ApiResponseError, readApiResponseError } from "@/lib/api-error";
import type { MemoryProject } from "@/lib/go-svc/go-svc-client.types";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import {
  fetchTranslationMemory,
  translationMemoryQueryKey,
} from "@/lib/memory/translation-memory-query";
import { parseLiveProviderMemoryId } from "@/lib/providers/jobs/tms-provider-resource-id";
import type {
  AnalysisFailure,
  FileMatchAnalysis,
  LanguageAnalysis,
} from "@/packages/memories/analysing-matches/match-analysis";
import {
  MatchAnalysis,
  MatchAnalysisMessage,
} from "@/packages/memories/analysing-matches/match-analysis-view";
import { matchAnalysisMessages as messages } from "@/packages/memories/analysing-matches/match-analysis.messages";

import { tmProjectsQueryKey } from "../../_components/workspace-memory-projects-dialog";

const FILE_LIMIT = 1000;
/** Each language compares the whole file, so only a few run at once. */
const LANGUAGES_AT_ONCE = 2;
const NO_LANGUAGES: string[] = [];

function useProjectFilePaths(organizationSlug: string, projectId: string | null) {
  const { client, loading } = useGoSvcClient();
  const { data, isError } = useQuery({
    queryKey: ["match-analysis-files", organizationSlug, projectId],
    enabled: !loading && projectId !== null,
    queryFn: async ({ signal }) => {
      const { files } = await client.project.files(
        organizationSlug,
        projectId!,
        { limit: FILE_LIMIT, resourceType: "file" },
        { signal },
      );
      return [...new Set(files.map((file) => file.sourcePath))];
    },
  });
  return { paths: data ?? [], isFailed: isError };
}

function analysisFailure(error: unknown): AnalysisFailure {
  if (error instanceof ApiResponseError) {
    if (error.code === "memory_match_unavailable") return "unavailable";
    if (error.code === "analysis_not_supported") return "unsupported";
  }
  return "other";
}

/** One analysis for each language, a few at a time, in the project's order. */
function useFileMatchAnalyses(input: {
  organizationSlug: string;
  projectId: string | null;
  sourcePath: string | null;
  locales: string[];
}) {
  const { organizationSlug, projectId, sourcePath, locales } = input;
  // Another file starts again with its first languages.
  const choice = `${projectId}\0${sourcePath}`;
  const [progress, setProgress] = useState({ choice, started: LANGUAGES_AT_ONCE });
  const started = progress.choice === choice ? progress.started : LANGUAGES_AT_ONCE;
  const queries = useQueries({
    queries: locales.map((targetLocale, index) => ({
      queryKey: ["match-analysis", organizationSlug, projectId, sourcePath, targetLocale],
      enabled: projectId !== null && sourcePath !== null && index < started,
      retry: false,
      queryFn: async ({ signal }: { signal: AbortSignal }): Promise<FileMatchAnalysis> => {
        const response = await apiClient.api.orgs[":organizationSlug"].projects[":projectId"][
          "match-analysis"
        ].$get(
          {
            param: { organizationSlug, projectId: projectId! },
            query: { sourcePath: sourcePath!, targetLocale },
          },
          { init: { signal } },
        );
        if (!response.ok) throw await readApiResponseError(response, "");
        return ((await response.json()) as { analysis: FileMatchAnalysis }).analysis;
      },
    })),
  });
  const settled = queries.filter((query) => query.isSuccess || query.isError).length;
  // A language that finishes lets the next one start.
  if (settled + LANGUAGES_AT_ONCE > started) {
    setProgress({ choice, started: settled + LANGUAGES_AT_ONCE });
  }

  const languages = queries.map((query, index): LanguageAnalysis => {
    const locale = locales[index]!;
    if (query.data) return { locale, status: "done", analysis: query.data };
    if (query.isError && !query.isFetching) {
      return { locale, status: "failed", failure: analysisFailure(query.error) };
    }
    return { locale, status: index < started ? "running" : "waiting" };
  });
  return {
    languages,
    retry: (locale: string) => void queries[locales.indexOf(locale)]?.refetch(),
  };
}

function WorkspaceMatchAnalysis({
  organizationSlug,
  memoryId,
  projects,
}: {
  organizationSlug: string;
  memoryId: string;
  projects: MemoryProject[];
}) {
  const [projectId, setProjectId] = useState(projects.length === 1 ? projects[0]!.projectId : null);
  const [sourcePath, setSourcePath] = useState<string | null>(null);
  const project = projects.find((candidate) => candidate.projectId === projectId);
  const files = useProjectFilePaths(organizationSlug, projectId);

  const { languages, retry } = useFileMatchAnalyses({
    organizationSlug,
    projectId,
    sourcePath,
    locales: project?.targetLocales ?? NO_LANGUAGES,
  });

  return (
    <MatchAnalysis
      memoryId={memoryId}
      projects={projects.map((candidate) => ({
        id: candidate.projectId,
        name: candidate.projectName,
        targetLocales: candidate.targetLocales,
      }))}
      projectId={projectId}
      files={files}
      sourcePath={sourcePath}
      languages={languages}
      onProjectChange={(next) => {
        setProjectId(next);
        setSourcePath(null);
      }}
      onFileChange={setSourcePath}
      onRetry={retry}
    />
  );
}

/** How much of a project's file the translation memories already translate, language by language. */
export function WorkspaceMatchAnalysisPage({
  organizationSlug,
  memoryId,
}: {
  organizationSlug: string;
  memoryId: string;
}) {
  const intl = useIntl();
  const { client, loading } = useGoSvcClient();
  const isProviderMemory = Boolean(parseLiveProviderMemoryId(memoryId));
  const memoryQuery = useQuery({
    queryKey: translationMemoryQueryKey(organizationSlug, memoryId),
    enabled: !loading,
    queryFn: ({ signal }) =>
      fetchTranslationMemory({
        client,
        organizationSlug,
        memoryId,
        signal,
        fallbackMessage: intl.formatMessage(messages.loadFailedTitle),
      }),
  });
  const projectsQuery = useQuery({
    queryKey: tmProjectsQueryKey(organizationSlug, memoryId),
    enabled: !loading && !isProviderMemory,
    queryFn: async () => (await client.memory.projects.list(organizationSlug, memoryId)).projects,
  });
  const failed = [memoryQuery, projectsQuery].find((query) => query.isError && !query.data);

  let content = (
    <Box
      display="grid"
      spacing="2u"
      role="status"
      aria-label={intl.formatMessage(messages.loading)}
    >
      <Skeleton height={36} width="full" />
      <Skeleton height={36} width="full" />
    </Box>
  );
  if (failed) {
    content = (
      <LoadError
        titleTagName="h2"
        title={<FormattedMessage {...messages.loadFailedTitle} />}
        description={goSvcErrorMessage(failed.error, "")}
        retrying={failed.isFetching}
        onRetry={() => void failed.refetch()}
      />
    );
  } else if (isProviderMemory) {
    content = <MatchAnalysisMessage about="provider" />;
  } else if (projectsQuery.data?.length === 0) {
    content = <MatchAnalysisMessage about="no-projects" />;
  } else if (memoryQuery.data && projectsQuery.data) {
    content = (
      <WorkspaceMatchAnalysis
        key={memoryId}
        organizationSlug={organizationSlug}
        memoryId={memoryId}
        projects={projectsQuery.data}
      />
    );
  }

  return (
    <Box
      tagName="main"
      centered
      width="full"
      maxWidth="wide"
      display="flex"
      flexDirection="column"
      spacing="4u"
      data-testid="page-translation-memory-analysis"
    >
      <PageHeader
        titleVisibility="visible"
        back={{
          label: <FormattedMessage {...messages.back} />,
          link: <OrgNavLink href={`/org/${organizationSlug}/translation-memories/${memoryId}`} />,
        }}
        title={<FormattedMessage {...messages.title} />}
        description={memoryQuery.data?.name}
      />
      {content}
    </Box>
  );
}
