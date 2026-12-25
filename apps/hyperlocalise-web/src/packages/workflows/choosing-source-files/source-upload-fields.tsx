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
import { useMemo, useState } from "react";
import {
  CheckCircleIcon,
  FolderOpenIcon,
  MinusCircleIcon,
  PlusIcon,
  XIcon,
} from "@phosphor-icons/react";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { List } from "@/components/ui/list";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/primitives/cn";
import {
  MAX_SOURCE_PATH_PATTERNS,
  sourcePathMatches,
  sourcePathPatternError,
  type SourcePathMatchSyntax,
  type SourcePathPatternError,
} from "@/lib/visual-workflows/dispatch/source-path-filter";
import {
  mergeSourcePathPicks,
  sourcePathPatternToPick,
} from "@/lib/visual-workflows/editor/source-path-picks";
import type { VisualWorkflowSourceUploadTriggerConfig } from "@/lib/visual-workflows/schema/types";

import {
  firstProjectToBrowse,
  SourceFilePickerDialog,
  type SourceUploadPickerProject,
} from "./source-file-picker-dialog";
import { SOURCE_PATH_LIMIT, type SourcePaths } from "./source-paths";

import { sourceUploadFieldsMessages as messages } from "./source-upload-fields.messages";

const EXAMPLES: Record<SourcePathMatchSyntax, readonly string[]> = {
  glob: ["**/*.json", "locales/en/**", "*.{md,mdx}", "docs/**/*.md"],
  regex: ["^locales/en/.*\\.json$", "\\.(md|mdx)$", "^content/(blog|docs)/"],
};

const MATCH_EXAMPLE_COUNT = 5;

const PATTERN_ERROR_MESSAGES: Record<SourcePathPatternError, MessageDescriptor> = {
  empty: messages.patternEmpty,
  too_long: messages.patternTooLong,
  invalid: messages.patternInvalid,
  unsafe: messages.patternUnsafe,
};

/**
 * Which uploads start a Source upload workflow: new files or updates too, and which paths. The
 * "Try a path" box and the match count run the same matcher as the dispatcher, so what they show is
 * what runs. With `projectFiles`, people can also browse a project and check files and folders.
 */
export function SourceUploadFields({
  config,
  onChangeConfig,
  projects = [],
  browsing,
}: {
  config: VisualWorkflowSourceUploadTriggerConfig;
  onChangeConfig: (config: VisualWorkflowSourceUploadTriggerConfig) => void;
  /** Projects the picker can browse. */
  projects?: readonly SourceUploadPickerProject[];
  /** The files of a project; without it there is no picker and no match count. */
  browsing?: {
    /** The files of the trigger's project. */
    files: SourcePaths;
    /** The project open in the picker, and its files. */
    pickerProjectId: string | undefined;
    onPickerProjectChange: (projectId: string | undefined) => void;
    pickerFiles: SourcePaths;
  };
}) {
  const intl = useIntl();
  const [testPath, setTestPath] = useState("");
  const [pickerOpen, setPickerOpen] = useState(false);
  const syntax = config.pathSyntax ?? "glob";
  const startRun = config.startRun ?? "file";
  const patterns = config.pathPatterns ?? [];
  const usablePatterns = patterns.filter((pattern) => !sourcePathPatternError(pattern, syntax));
  const canAddPattern = patterns.length < MAX_SOURCE_PATH_PATTERNS;

  const setPatterns = (next: string[]) =>
    onChangeConfig({ ...config, pathPatterns: next.length > 0 ? next : undefined });
  const addPattern = (pattern: string) => {
    if (!canAddPattern || patterns.includes(pattern)) return;
    // Fill an empty row before adding another.
    const emptyIndex = patterns.findIndex((existing) => !existing.trim());
    setPatterns(
      emptyIndex >= 0
        ? patterns.map((existing, index) => (index === emptyIndex ? pattern : existing))
        : [...patterns, pattern],
    );
  };

  const handWrittenCount = patterns.filter(
    (pattern) => pattern.trim() && !sourcePathPatternToPick(pattern),
  ).length;
  const canBrowse = Boolean(browsing) && syntax === "glob";

  const trimmedTestPath = testPath.trim();
  const testMatches = sourcePathMatches(trimmedTestPath, { syntax, patterns });

  return (
    <Box display="grid" spacing="3u">
      <Box display="grid" spacing="1u">
        <Label id="vw-source-uploads-label">
          <FormattedMessage {...messages.uploadsLabel} />
        </Label>
        <Tabs
          value={config.uploads ?? "new_and_updated"}
          onValueChange={(value) =>
            onChangeConfig({
              ...config,
              uploads: value === "new" ? "new" : undefined,
            })
          }
        >
          <TabsList aria-labelledby="vw-source-uploads-label" width="fill">
            <TabsTrigger value="new_and_updated">
              <FormattedMessage {...messages.uploadsNewAndUpdated} />
            </TabsTrigger>
            <TabsTrigger value="new">
              <FormattedMessage {...messages.uploadsNewOnly} />
            </TabsTrigger>
          </TabsList>
        </Tabs>
      </Box>

      <Box display="grid" spacing="1u">
        <Label id="vw-source-start-run-label">
          <FormattedMessage {...messages.startRunLabel} />
        </Label>
        <Tabs
          value={startRun}
          onValueChange={(value) =>
            // "For each file" is stored as no setting, as workflows made before this choice have.
            onChangeConfig({
              ...config,
              startRun: value === "batch" ? "batch" : undefined,
              skipUnchanged: value === "batch" ? config.skipUnchanged : undefined,
            })
          }
        >
          <TabsList aria-labelledby="vw-source-start-run-label" width="fill">
            <TabsTrigger value="file">
              <FormattedMessage {...messages.startRunFile} />
            </TabsTrigger>
            <TabsTrigger value="batch">
              <FormattedMessage {...messages.startRunBatch} />
            </TabsTrigger>
          </TabsList>
        </Tabs>
        <Text size="small" tone="subtle">
          <FormattedMessage
            {...(startRun === "batch" ? messages.startRunBatchHelp : messages.startRunFileHelp)}
          />
        </Text>
        {startRun === "batch" ? (
          <Box display="flex" alignY="center" spacing="1u" paddingTop="0.5u">
            <Checkbox
              id="vw-source-skip-unchanged"
              checked={config.skipUnchanged === true}
              onCheckedChange={(checked) =>
                onChangeConfig({ ...config, skipUnchanged: checked === true ? true : undefined })
              }
            />
            <Label htmlFor="vw-source-skip-unchanged">
              <FormattedMessage {...messages.skipUnchanged} />
            </Label>
          </Box>
        ) : null}
      </Box>

      <fieldset className="grid gap-3">
        <Row spacing="1.5u" alignX="spaceBetween" alignY="center" width="auto">
          <legend className="text-sm font-medium text-foreground">
            <FormattedMessage {...messages.filterLabel} />
          </legend>
          <Tabs
            value={syntax}
            onValueChange={(value) =>
              onChangeConfig({ ...config, pathSyntax: value === "regex" ? "regex" : undefined })
            }
          >
            <TabsList aria-label={intl.formatMessage(messages.syntaxLabel)}>
              <TabsTrigger value="glob">
                <FormattedMessage {...messages.syntaxGlob} />
              </TabsTrigger>
              <TabsTrigger value="regex">
                <FormattedMessage {...messages.syntaxRegex} />
              </TabsTrigger>
            </TabsList>
          </Tabs>
        </Row>

        {patterns.length > 0 ? (
          <List spacing="1u">
            {patterns.map((pattern, index) => {
              const error = sourcePathPatternError(pattern, syntax);
              const errorId = `vw-source-pattern-${index}-error`;
              return (
                <Box key={index} tagName="li" display="grid" spacing="0.5u">
                  <Row spacing="1u" alignY="center" width="auto">
                    <Input
                      value={pattern}
                      autoFocus={!pattern && index === patterns.length - 1}
                      font="mono"
                      spellCheck={false}
                      aria-label={intl.formatMessage(messages.patternLabel, { number: index + 1 })}
                      aria-invalid={error ? true : undefined}
                      aria-describedby={error ? errorId : undefined}
                      placeholder={EXAMPLES[syntax][0]}
                      onChange={(event) =>
                        setPatterns(
                          patterns.map((existing, at) =>
                            at === index ? event.target.value : existing,
                          ),
                        )
                      }
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label={intl.formatMessage(messages.removePattern, {
                        number: index + 1,
                      })}
                      onClick={() => setPatterns(patterns.filter((_, at) => at !== index))}
                    >
                      <XIcon aria-hidden />
                    </Button>
                  </Row>
                  {error ? (
                    <Text id={errorId} size="xsmall" tone="critical">
                      <FormattedMessage {...PATTERN_ERROR_MESSAGES[error]} />
                    </Text>
                  ) : null}
                </Box>
              );
            })}
          </List>
        ) : (
          <Text size="small" tone="subtle">
            <FormattedMessage {...messages.filterEmptyHint} />
          </Text>
        )}

        <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false} width="auto">
          {canBrowse ? (
            <Button
              type="button"
              variant="outline"
              size="xs"
              onClick={() => {
                browsing?.onPickerProjectChange(firstProjectToBrowse(projects, config.projectId));
                setPickerOpen(true);
              }}
            >
              <FolderOpenIcon aria-hidden data-icon="inline-start" />
              <FormattedMessage {...messages.browseFiles} />
            </Button>
          ) : null}
          <Button
            type="button"
            variant="outline"
            size="xs"
            disabled={!canAddPattern}
            onClick={() => setPatterns([...patterns, ""])}
          >
            <PlusIcon aria-hidden data-icon="inline-start" />
            <FormattedMessage {...messages.addPattern} />
          </Button>
          <Box tagName="span" paddingStart="0.5u" textSize="xsmall" textTone="subtle">
            <FormattedMessage {...messages.examplesLabel} />
          </Box>
          {EXAMPLES[syntax].map((example) => (
            <Button
              key={example}
              type="button"
              variant="ghost"
              size="xs"
              font="mono"
              disabled={!canAddPattern || patterns.includes(example)}
              aria-label={intl.formatMessage(messages.addExample, { pattern: example })}
              onClick={() => addPattern(example)}
            >
              {example}
            </Button>
          ))}
        </Row>

        <Text size="small" tone="subtle">
          <FormattedMessage {...(syntax === "glob" ? messages.globHint : messages.regexHint)} />
        </Text>

        {browsing && usablePatterns.length > 0 ? (
          <ProjectMatchSummary
            files={browsing.files}
            projectId={config.projectId}
            projectName={projects.find((project) => project.id === config.projectId)?.name}
            syntax={syntax}
            patterns={usablePatterns}
          />
        ) : null}
      </fieldset>

      {canBrowse && browsing ? (
        <SourceFilePickerDialog
          open={pickerOpen}
          onOpenChange={setPickerOpen}
          projects={projects}
          projectId={browsing.pickerProjectId}
          onProjectChange={browsing.onPickerProjectChange}
          patterns={patterns}
          maxPicks={MAX_SOURCE_PATH_PATTERNS - handWrittenCount}
          files={browsing.pickerFiles}
          onConfirm={({ projectId, picks }) => {
            const next = mergeSourcePathPicks(patterns, picks);
            onChangeConfig({
              ...config,
              projectId,
              pathSyntax: undefined,
              pathPatterns: next.length > 0 ? next : undefined,
            });
            setPickerOpen(false);
          }}
        />
      ) : null}

      {usablePatterns.length > 0 ? (
        <Box display="grid" spacing="1u">
          <Label htmlFor="vw-source-test-path">
            <FormattedMessage {...messages.testLabel} />
          </Label>
          <Input
            id="vw-source-test-path"
            value={testPath}
            font="mono"
            spellCheck={false}
            placeholder="locales/en/app.json"
            onChange={(event) => setTestPath(event.target.value)}
          />
          <p
            aria-live="polite"
            className={cn(
              "flex min-h-5 items-center gap-1.5 text-xs",
              testMatches ? "text-success" : "text-muted-foreground",
            )}
          >
            {trimmedTestPath ? (
              testMatches ? (
                <>
                  <CheckCircleIcon aria-hidden className="size-4" />
                  <FormattedMessage {...messages.testMatches} />
                </>
              ) : (
                <>
                  <MinusCircleIcon aria-hidden className="size-4" />
                  <FormattedMessage {...messages.testSkipped} />
                </>
              )
            ) : null}
          </p>
        </Box>
      ) : null}
    </Box>
  );
}

/** How many of the project's current files the filter lets through, with a few of them. */
function ProjectMatchSummary({
  files,
  projectId,
  projectName,
  syntax,
  patterns,
}: {
  files: SourcePaths;
  projectId: string | undefined;
  projectName: string | undefined;
  syntax: SourcePathMatchSyntax;
  patterns: readonly string[];
}) {
  const { paths } = files;
  const matched = useMemo(
    () => (paths ?? []).filter((path) => sourcePathMatches(path, { syntax, patterns })),
    [paths, syntax, patterns],
  );

  if (!projectId) {
    return (
      <Text size="xsmall" tone="subtle">
        <FormattedMessage {...messages.matchPickProject} />
      </Text>
    );
  }
  if (!paths && !files.failed) {
    return (
      <Row
        tagName="p"
        spacing="1u"
        alignY="center"
        textSize="xsmall"
        textTone="subtle"
        width="auto"
      >
        <Spinner size="xs" />
        <FormattedMessage {...messages.matchLoading} />
      </Row>
    );
  }
  if (!paths) return null;

  const truncated = paths.length >= SOURCE_PATH_LIMIT;
  const examples = matched.slice(0, MATCH_EXAMPLE_COUNT);
  return (
    <Box
      aria-live="polite"
      display="grid"
      spacing="1u"
      borderRadius="standard"
      border="standard"
      background="faint"
      paddingX="1.5u"
      paddingY="1u"
    >
      <Text size="xsmall" weight="medium" tone={matched.length > 0 ? "content" : "subtle"}>
        <FormattedMessage
          {...(truncated ? messages.matchCountTruncated : messages.matchCount)}
          values={{ matched: matched.length, total: paths.length, project: projectName ?? "" }}
        />
      </Text>
      {examples.length > 0 ? (
        <List spacing="0.25u">
          {examples.map((path) => (
            <Text tagName="li" key={path} lineClamp={1} font="mono" size="xsmall" tone="subtle">
              {path}
            </Text>
          ))}
          {matched.length > examples.length ? (
            <Text tagName="li" size="xsmall" tone="subtle">
              <FormattedMessage
                {...messages.matchMore}
                values={{ count: matched.length - examples.length }}
              />
            </Text>
          ) : null}
        </List>
      ) : (
        <Text size="xsmall" tone="subtle">
          <FormattedMessage {...messages.matchNone} />
        </Text>
      )}
    </Box>
  );
}
