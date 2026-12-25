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
import { useState } from "react";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { Badge } from "@/components/ui/badge";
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
import { FileLabel } from "@/components/ui/file-label";
import { Language } from "@/components/ui/language";
import { Grid } from "@/components/ui/layout/grid";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { List, ListItem } from "@/components/ui/list";
import { OperationProgress } from "@/components/ui/operation-progress";
import { Section } from "@/components/ui/section";
import { Text } from "@/components/ui/typography";
import { formatLocaleDisplayName } from "@/lib/i18n/locale-display-names.messages";
import { DownloadCsvButton } from "@/packages/reports/showing-figures/download-csv-button";
import { ReportSelect } from "@/packages/reports/showing-figures/report-select";

import { BandBreakdown } from "./comparing-languages/band-breakdown";
import { LanguageRow, WorkLegend } from "./comparing-languages/language-row";
import {
  matchAnalysisCsv,
  type AnalysedProject,
  type FileMatchAnalysis,
  type LanguageAnalysis,
  type ProjectFilePaths,
} from "./match-analysis";
import { matchAnalysisMessages as messages } from "./match-analysis.messages";

/** Says why there is no analysis, and what to do about it. */
export function MatchAnalysisMessage({
  about,
}: {
  about: "choose" | "no-projects" | "no-languages" | "empty-file" | "provider";
}) {
  const [title, description] = MESSAGES[about];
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

const MESSAGES = {
  choose: [messages.chooseTitle, messages.chooseDescription],
  "no-projects": [messages.noProjectsTitle, messages.noProjectsDescription],
  "no-languages": [messages.noLocalesTitle, messages.noLocalesDescription],
  "empty-file": [messages.emptyFileTitle, messages.emptyFileDescription],
  provider: [messages.providerTitle, messages.providerDescription],
} satisfies Record<string, [MessageDescriptor, MessageDescriptor]>;

function FilePicker({
  files,
  value,
  disabled,
  onValueChange,
}: {
  files: ProjectFilePaths;
  value: string | null;
  disabled: boolean;
  onValueChange: (sourcePath: string | null) => void;
}) {
  const intl = useIntl();
  return (
    <Field>
      <FieldLabel>
        <FormattedMessage {...messages.file} />
      </FieldLabel>
      <Combobox
        items={files.paths}
        itemToValue={(path) => path}
        itemToLabel={(path) => path}
        value={value}
        disabled={disabled}
        onValueChange={(next) => onValueChange(next ?? null)}
      >
        <ComboboxInput
          triggerLabel={intl.formatMessage(messages.file)}
          placeholder={intl.formatMessage(messages.filePlaceholder)}
        />
        <ComboboxContent>
          <ComboboxEmpty>
            <FormattedMessage {...(files.isFailed ? messages.filesFailed : messages.noFiles)} />
          </ComboboxEmpty>
          <ComboboxList>
            {(path: string) => (
              <ComboboxItem key={path} value={path} aria-label={path}>
                <FileLabel path={path} />
              </ComboboxItem>
            )}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>
    </Field>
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
              <Text tagName="span" size="small" weight="medium" lang="" dir="auto">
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
  memoryId,
  project,
  sourcePath,
  languages,
  onRetry,
}: {
  memoryId: string;
  project: AnalysedProject;
  sourcePath: string;
  languages: LanguageAnalysis[];
  onRetry: (locale: string) => void;
}) {
  const intl = useIntl();
  const [locale, setLocale] = useState(project.targetLocales[0]!);
  const selected = languages.find((language) => language.locale === locale);
  const first = languages.find((language) => language.status === "done")?.analysis;
  const failed = languages.filter(({ status }) => status === "failed").length;
  const completed = languages.filter(({ status }) => status === "done").length;
  const selectedAnalysis = selected?.status === "done" ? selected.analysis : null;

  if (first?.segments === 0) return <MatchAnalysisMessage about="empty-file" />;

  const downloadCsv = async (analysis: FileMatchAnalysis) => {
    const csv = matchAnalysisCsv({ projectName: project.name, sourcePath, analysis });
    return {
      blob: new Blob([csv], { type: "text/csv;charset=utf-8" }),
      filename: `match-analysis-${sourcePath.split("/").at(-1)}-${analysis.targetLocale}.csv`,
    };
  };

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
        actions={
          completed + failed < languages.length ? (
            <OperationProgress
              layout="inline"
              label={<FormattedMessage {...messages.progress} />}
              completed={completed}
              failed={failed}
              total={languages.length}
            />
          ) : undefined
        }
      >
        <Rows spacing="1u">
          <WorkLegend />
          <List variant="divided" frame="outline">
            {languages.map((language) => (
              <LanguageRow key={language.locale} language={language} onRetry={onRetry} />
            ))}
          </List>
        </Rows>
      </Section>
      <Section
        title={
          <FormattedMessage
            {...messages.breakdownTitle}
            values={{ language: formatLocaleDisplayName(intl, locale) }}
          />
        }
        actions={
          <>
            {languages.length > 1 ? (
              <ReportSelect
                hideLabel
                width="md"
                label={intl.formatMessage(messages.language)}
                value={locale}
                options={languages.map((language) => ({
                  value: language.locale,
                  label: formatLocaleDisplayName(intl, language.locale),
                  content: <Language locale={language.locale} />,
                }))}
                onChange={setLocale}
              />
            ) : null}
            {selectedAnalysis ? (
              <DownloadCsvButton download={() => downloadCsv(selectedAnalysis)} />
            ) : null}
          </>
        }
      >
        {selectedAnalysis ? (
          <BandBreakdown analysis={selectedAnalysis} />
        ) : (
          <Text size="small">
            <FormattedMessage
              {...(selected?.status === "failed" ? messages.couldNotCompare : messages.analysing)}
            />
          </Text>
        )}
      </Section>
      {first ? <MemoriesCompared memories={first.memories} memoryId={memoryId} /> : null}
    </>
  );
}

/**
 * How much of a project's file the translation memories already translate: the choice of a file, then
 * its languages side by side, the match bands of one of them, and the memories that were compared.
 */
export function MatchAnalysis({
  memoryId,
  projects,
  projectId,
  files,
  sourcePath,
  languages,
  onProjectChange,
  onFileChange,
  onRetry,
}: {
  /** The memory people came from. */
  memoryId: string;
  /** The projects that use it, at least one. */
  projects: AnalysedProject[];
  projectId: string | null;
  files: ProjectFilePaths;
  sourcePath: string | null;
  /** One for each target language of the project, in its order. */
  languages: LanguageAnalysis[];
  onProjectChange: (projectId: string) => void;
  onFileChange: (sourcePath: string | null) => void;
  /** Compares a language that failed once more. */
  onRetry: (locale: string) => void;
}) {
  const intl = useIntl();
  const project = projects.find((candidate) => candidate.id === projectId);

  let result = <MatchAnalysisMessage about="choose" />;
  if (project?.targetLocales.length === 0) {
    result = <MatchAnalysisMessage about="no-languages" />;
  } else if (project && sourcePath) {
    result = (
      <FileAnalysis
        key={`${project.id}\0${sourcePath}`}
        memoryId={memoryId}
        project={project}
        sourcePath={sourcePath}
        languages={languages}
        onRetry={onRetry}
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
            options={projects.map(({ id, name }) => ({ value: id, label: name }))}
            onChange={onProjectChange}
          />
          <FilePicker
            key={projectId}
            files={files}
            value={sourcePath}
            disabled={projectId === null}
            onValueChange={onFileChange}
          />
        </Grid>
      </Section>
      {result}
    </>
  );
}
