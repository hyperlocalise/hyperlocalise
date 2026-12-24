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
import { DownloadSimpleIcon } from "@phosphor-icons/react";
import { useQueries, useQuery } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { LocaleName } from "@/components/locale-name/locale-name";
import {
  formatCount,
  formatShare,
  joinSentences,
  TIER_COLORS,
} from "@/components/reports/report-format";
import { ReportSelect } from "@/components/reports/reports-filter-bar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@/components/ui/combobox";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { Field, FieldLabel } from "@/components/ui/field";
import { Box } from "@/components/ui/layout/box";
import { Grid } from "@/components/ui/layout/grid";
import { Row } from "@/components/ui/layout/row";
import { List, ListItem } from "@/components/ui/list";
import { LoadError } from "@/components/ui/load-error";
import { PageHeader } from "@/components/ui/page-header";
import { Section } from "@/components/ui/section";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Text } from "@/components/ui/typography";
import { apiClient } from "@/lib/api-client-instance";
import { ApiResponseError, readApiResponseError } from "@/lib/api-error";
import type { MemoryProject } from "@/lib/go-svc/go-svc-client.types";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { saveGoSvcDownload } from "@/lib/go-svc/save-go-svc-download";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { formatLocaleDisplayName } from "@/lib/i18n/locale-display-names.messages";
import {
  listedBands,
  matchAnalysisCsv,
  summariseMatchAnalysis,
  wordShare,
} from "@/lib/memory/match-analysis-summary";
import {
  fetchTranslationMemory,
  translationMemoryQueryKey,
} from "@/lib/memory/translation-memory-query";
import { parseLiveProviderMemoryId } from "@/lib/providers/jobs/tms-provider-resource-id";
import type { FileMatchAnalysis } from "@/lib/reporting/file-match-analysis";
import { BAND_TIER_OF } from "@/lib/reporting/report-units";
import type { MatchBucket } from "@/lib/reporting/word-analysis";

import { tmProjectsQueryKey } from "../../_components/tm-projects-dialog";
import { tmAnalysisPageMessages as messages } from "./tm-analysis-page.messages";

const FILE_LIMIT = 1000;
/** Each language compares the whole file, so only a few run at once. */
const LANGUAGES_AT_ONCE = 2;

const BANDS: Record<MatchBucket, { label: MessageDescriptor; work: MessageDescriptor }> = {
  "101": { label: messages.band101, work: messages.work101 },
  "100": { label: messages.band100, work: messages.work100 },
  "95-99": { label: messages.band95, work: messages.work95 },
  "85-94": { label: messages.band85, work: messages.work85 },
  "75-84": { label: messages.band75, work: messages.work75 },
  "50-74": { label: messages.band50, work: messages.work50 },
  repetition: { label: messages.bandRepetition, work: messages.workRepetition },
  new: { label: messages.bandNew, work: messages.workNew },
  unavailable: { label: messages.bandUnavailable, work: messages.workUnavailable },
};

/** Repeated text is not from memory, so it does not take the colour of an exact match. */
function bandColor(bucket: MatchBucket) {
  return bucket === "repetition" ? "var(--muted-foreground)" : TIER_COLORS[BAND_TIER_OF[bucket]];
}

function Message({
  title,
  description,
}: {
  title: MessageDescriptor;
  description: MessageDescriptor;
}) {
  return (
    <Empty frame="outline">
      <EmptyHeader>
        <EmptyTitle>
          <FormattedMessage {...title} />
        </EmptyTitle>
        <EmptyDescription>
          <FormattedMessage {...description} />
        </EmptyDescription>
      </EmptyHeader>
    </Empty>
  );
}

function Loading() {
  const intl = useIntl();
  return (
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
}

function FilePicker({
  organizationSlug,
  projectId,
  value,
  onValueChange,
}: {
  organizationSlug: string;
  projectId: string | null;
  value: string | null;
  onValueChange: (sourcePath: string | null) => void;
}) {
  const intl = useIntl();
  const { client, loading } = useGoSvcClient();
  const filesQuery = useQuery({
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
  return (
    <Field>
      <FieldLabel>
        <FormattedMessage {...messages.file} />
      </FieldLabel>
      <Combobox
        items={filesQuery.data ?? []}
        itemToValue={(path) => path}
        itemToLabel={(path) => path}
        value={value}
        disabled={projectId === null}
        onValueChange={(next) => onValueChange(next ?? null)}
      >
        <ComboboxInput
          triggerLabel={intl.formatMessage(messages.file)}
          placeholder={intl.formatMessage(messages.filePlaceholder)}
        />
        <ComboboxContent>
          <ComboboxEmpty>
            <FormattedMessage {...(filesQuery.isError ? messages.filesFailed : messages.noFiles)} />
          </ComboboxEmpty>
          <ComboboxList>
            {(path: string) => (
              <ComboboxItem key={path} value={path}>
                {path}
              </ComboboxItem>
            )}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>
    </Field>
  );
}

function analysisErrorMessage(error: unknown) {
  if (error instanceof ApiResponseError) {
    if (error.code === "memory_match_unavailable") return messages.unavailable;
    if (error.code === "analysis_not_supported") return messages.unsupported;
  }
  return messages.failed;
}

/** One analysis for each language, a few at a time, in the project's order. */
function useFileMatchAnalyses(input: {
  organizationSlug: string;
  projectId: string;
  sourcePath: string;
  locales: string[];
}) {
  const { organizationSlug, projectId, sourcePath, locales } = input;
  const [started, setStarted] = useState(LANGUAGES_AT_ONCE);
  const queries = useQueries({
    queries: locales.map((targetLocale, index) => ({
      queryKey: ["match-analysis", organizationSlug, projectId, sourcePath, targetLocale],
      enabled: index < started,
      retry: false,
      queryFn: async ({ signal }: { signal: AbortSignal }): Promise<FileMatchAnalysis> => {
        const response = await apiClient.api.orgs[":organizationSlug"].projects[":projectId"][
          "match-analysis"
        ].$get(
          { param: { organizationSlug, projectId }, query: { sourcePath, targetLocale } },
          { init: { signal } },
        );
        if (!response.ok) throw await readApiResponseError(response, "");
        return ((await response.json()) as { analysis: FileMatchAnalysis }).analysis;
      },
    })),
  });
  const settled = queries.filter((query) => query.isSuccess || query.isError).length;
  // A language that finishes lets the next one start.
  if (settled + LANGUAGES_AT_ONCE > started) setStarted(settled + LANGUAGES_AT_ONCE);
  return queries.map((query, index) => ({ query, waiting: index >= started }));
}

type LanguageQuery = ReturnType<typeof useFileMatchAnalyses>[number];

/** The file's words by match band, best match first. The band table beside it says the numbers. */
function BandBar({ analysis }: { analysis: FileMatchAnalysis }) {
  return (
    <Text tagName="span" size="inherit" aria-hidden>
      {/* oxlint-disable-next-line hyperlocalise/no-raw-html -- a drawn bar, not text */}
      <span className="flex h-3 w-full gap-px overflow-hidden rounded-full">
        {listedBands(analysis.bands)
          .filter((band) => band.words > 0)
          .map((band) => (
            // oxlint-disable-next-line hyperlocalise/no-raw-html -- one part of the drawn bar
            <span
              key={band.bucket}
              style={{
                width: `${wordShare(band.words, analysis.words) * 100}%`,
                background: bandColor(band.bucket),
              }}
            />
          ))}
      </span>
    </Text>
  );
}

function LanguageRow({ locale, language }: { locale: string; language: LanguageQuery }) {
  const intl = useIntl();
  const { query, waiting } = language;
  let status: ReactNode = (
    <FormattedMessage {...(waiting ? messages.waiting : messages.analysing)} />
  );
  if (query.data) {
    const share = summariseMatchAnalysis(query.data).reusedShare;
    status = (
      <FormattedMessage
        {...messages.reusedOf}
        values={{ share: formatShare(intl, share), words: query.data.words }}
      />
    );
  } else if (query.isError && !query.isFetching) {
    status = <FormattedMessage {...analysisErrorMessage(query.error)} />;
  }
  return (
    <ListItem>
      <Box display="grid" spacing="1u" paddingY="1u" width="full">
        <Row alignX="spaceBetween" alignY="center" spacing="2u" wrap="wrap">
          <Text tagName="span" size="small">
            <LocaleName locale={locale} />
          </Text>
          <Text tagName="span" size="small" tone="subtle" numeric="tabular">
            {status}
          </Text>
        </Row>
        {query.data ? <BandBar analysis={query.data} /> : null}
        {query.isError && !query.isFetching ? (
          <Box display="flex">
            <Button type="button" variant="outline" size="sm" onClick={() => void query.refetch()}>
              <FormattedMessage {...messages.retry} />
            </Button>
          </Box>
        ) : null}
        {query.isFetching && !query.data ? <Skeleton height={12} width="full" /> : null}
      </Box>
    </ListItem>
  );
}

function BandTable({ analysis, label }: { analysis: FileMatchAnalysis; label: string }) {
  const intl = useIntl();
  return (
    <Table frame="outline" minWidth="large" aria-label={label}>
      <TableHeader>
        <TableRow>
          <TableHead>
            <FormattedMessage {...messages.band} />
          </TableHead>
          <TableHead>
            <FormattedMessage {...messages.work} />
          </TableHead>
          <TableHead numeric>
            <FormattedMessage {...messages.segments} />
          </TableHead>
          <TableHead numeric>
            <FormattedMessage {...messages.words} />
          </TableHead>
          <TableHead numeric>
            <FormattedMessage {...messages.share} />
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {listedBands(analysis.bands).map(({ bucket, segments, words }) => (
          <TableRow key={bucket}>
            <TableCell>
              <Row alignY="center" spacing="1u">
                <Text tagName="span" size="inherit" aria-hidden>
                  {/* oxlint-disable-next-line hyperlocalise/no-raw-html -- a colour swatch, not text */}
                  <span
                    className="block size-2.5 rounded-sm"
                    style={{ background: bandColor(bucket) }}
                  />
                </Text>
                <FormattedMessage {...BANDS[bucket].label} />
              </Row>
            </TableCell>
            <TableCell tone="subtle">
              <FormattedMessage {...BANDS[bucket].work} />
            </TableCell>
            <TableCell numeric>{formatCount(intl, segments)}</TableCell>
            <TableCell numeric>{formatCount(intl, words)}</TableCell>
            <TableCell numeric>{formatShare(intl, wordShare(words, analysis.words))}</TableCell>
          </TableRow>
        ))}
        <TableRow>
          <TableCell colSpan={2}>
            <FormattedMessage {...messages.total} />
          </TableCell>
          <TableCell numeric>{formatCount(intl, analysis.segments)}</TableCell>
          <TableCell numeric>{formatCount(intl, analysis.words)}</TableCell>
          <TableCell numeric>
            {formatShare(intl, wordShare(analysis.words, analysis.words))}
          </TableCell>
        </TableRow>
      </TableBody>
    </Table>
  );
}

function Breakdown({
  analysis,
  project,
  sourcePath,
}: {
  analysis: FileMatchAnalysis;
  project: MemoryProject;
  sourcePath: string;
}) {
  const intl = useIntl();
  const language = formatLocaleDisplayName(intl, analysis.targetLocale);
  const { reused, repeated, remaining } = summariseMatchAnalysis(analysis);
  const exportCsv = () => {
    const csv = matchAnalysisCsv({ projectName: project.projectName, sourcePath, analysis });
    const file = sourcePath.split("/").at(-1);
    saveGoSvcDownload(
      {
        blob: new Blob([csv], { type: "text/csv;charset=utf-8" }),
        contentType: "text/csv",
        filename: `match-analysis-${file}-${analysis.targetLocale}.csv`,
        extension: "csv",
        warningCount: 0,
      },
      "match-analysis.csv",
    );
  };
  return (
    <Box display="grid" spacing="2u">
      <BandTable
        analysis={analysis}
        label={intl.formatMessage(messages.breakdownTitle, { language })}
      />
      <Row alignX="spaceBetween" alignY="center" spacing="2u" collapseBelow="small">
        <Text size="small" tone="subtle">
          {joinSentences([
            intl.formatMessage(reused > 0 ? messages.summary : messages.noMatches, {
              language,
              reused,
            }),
            repeated > 0 ? intl.formatMessage(messages.repeated, { count: repeated }) : null,
            remaining > 0 ? intl.formatMessage(messages.remaining, { count: remaining }) : null,
          ])}
        </Text>
        <Button type="button" variant="outline" size="sm" onClick={exportCsv}>
          <DownloadSimpleIcon data-icon="inline-start" />
          <FormattedMessage {...messages.export} />
        </Button>
      </Row>
    </Box>
  );
}

function MemoriesCompared({
  memories,
  memoryId,
}: {
  memories: FileMatchAnalysis["memories"];
  memoryId: string;
}) {
  return (
    <Section
      title={<FormattedMessage {...messages.memoriesTitle} />}
      description={<FormattedMessage {...messages.memoriesDescription} />}
    >
      <List variant="divided" frame="outline" ordered>
        {memories.map((memory) => (
          <ListItem key={memory.id}>
            <Row alignY="center" spacing="1u" wrap="wrap">
              <Text tagName="span" size="small">
                {memory.name}
              </Text>
              {memory.id === memoryId ? (
                <Badge intent="neutral" appearance="muted">
                  <FormattedMessage {...messages.thisMemory} />
                </Badge>
              ) : null}
              {memory.matchPenalty > 0 ? (
                <Text tagName="span" size="small" tone="subtle">
                  <FormattedMessage
                    {...messages.memoryPenalty}
                    values={{ penalty: memory.matchPenalty }}
                  />
                </Text>
              ) : null}
            </Row>
          </ListItem>
        ))}
      </List>
    </Section>
  );
}

function FileAnalysis({
  organizationSlug,
  memoryId,
  project,
  sourcePath,
}: {
  organizationSlug: string;
  memoryId: string;
  project: MemoryProject;
  sourcePath: string;
}) {
  const intl = useIntl();
  const locales = project.targetLocales;
  const [locale, setLocale] = useState(locales[0]!);
  const languages = useFileMatchAnalyses({
    organizationSlug,
    projectId: project.projectId,
    sourcePath,
    locales,
  });
  const first = languages.find(({ query }) => query.data)?.query.data;
  const selected = languages[locales.indexOf(locale)]?.query.data;

  if (first?.segments === 0) {
    return <Message title={messages.emptyFileTitle} description={messages.emptyFileDescription} />;
  }
  return (
    <>
      <Section
        title={<FormattedMessage {...messages.languagesTitle} />}
        description={
          first ? (
            <FormattedMessage
              {...messages.fileTotal}
              values={{
                segments: intl.formatMessage(messages.segmentCount, { count: first.segments }),
                words: intl.formatMessage(messages.wordCount, { count: first.words }),
              }}
            />
          ) : undefined
        }
      >
        <List variant="divided" frame="outline">
          {locales.map((targetLocale, index) => (
            <LanguageRow key={targetLocale} locale={targetLocale} language={languages[index]!} />
          ))}
        </List>
      </Section>
      <Section
        title={
          <FormattedMessage
            {...messages.breakdownTitle}
            values={{ language: formatLocaleDisplayName(intl, locale) }}
          />
        }
        actions={
          locales.length > 1 ? (
            <ReportSelect
              hideLabel
              label={intl.formatMessage(messages.language)}
              value={locale}
              options={locales.map((value) => ({
                value,
                label: formatLocaleDisplayName(intl, value),
              }))}
              onChange={setLocale}
            />
          ) : undefined
        }
      >
        {selected ? (
          <Breakdown analysis={selected} project={project} sourcePath={sourcePath} />
        ) : (
          <Text size="small" tone="subtle">
            <FormattedMessage
              {...(languages[locales.indexOf(locale)]?.query.isError
                ? messages.failed
                : messages.analysing)}
            />
          </Text>
        )}
      </Section>
      {first ? <MemoriesCompared memories={first.memories} memoryId={memoryId} /> : null}
    </>
  );
}

function Analysis({
  organizationSlug,
  memoryId,
  projects,
}: {
  organizationSlug: string;
  memoryId: string;
  projects: MemoryProject[];
}) {
  const intl = useIntl();
  const [projectId, setProjectId] = useState(projects.length === 1 ? projects[0]!.projectId : null);
  const [sourcePath, setSourcePath] = useState<string | null>(null);
  const project = projects.find((candidate) => candidate.projectId === projectId);

  let result = <Message title={messages.chooseTitle} description={messages.chooseDescription} />;
  if (project && project.targetLocales.length === 0) {
    result = (
      <Message title={messages.noLocalesTitle} description={messages.noLocalesDescription} />
    );
  } else if (project && sourcePath) {
    result = (
      <FileAnalysis
        key={`${project.projectId}\0${sourcePath}`}
        organizationSlug={organizationSlug}
        memoryId={memoryId}
        project={project}
        sourcePath={sourcePath}
      />
    );
  }

  return (
    <>
      <Section
        title={<FormattedMessage {...messages.introTitle} />}
        description={<FormattedMessage {...messages.introDescription} />}
      >
        <Grid columns={{ medium: 2, base: 1 }} spacing="2u">
          <ReportSelect
            width="full"
            label={intl.formatMessage(messages.project)}
            placeholder={intl.formatMessage(messages.projectPlaceholder)}
            value={projectId ?? ""}
            options={projects.map((candidate) => ({
              value: candidate.projectId,
              label: candidate.projectName,
            }))}
            onChange={(next) => {
              setProjectId(next);
              setSourcePath(null);
            }}
          />
          <FilePicker
            key={projectId}
            organizationSlug={organizationSlug}
            projectId={projectId}
            value={sourcePath}
            onValueChange={setSourcePath}
          />
        </Grid>
      </Section>
      {result}
    </>
  );
}

/** How much of a project's file the translation memories already translate, language by language. */
export function TmAnalysisPageContent({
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

  let content = <Loading />;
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
    content = <Message title={messages.providerTitle} description={messages.providerDescription} />;
  } else if (projectsQuery.data?.length === 0) {
    content = (
      <Message title={messages.noProjectsTitle} description={messages.noProjectsDescription} />
    );
  } else if (memoryQuery.data && projectsQuery.data) {
    content = (
      <Analysis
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
      spacing="3u"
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
