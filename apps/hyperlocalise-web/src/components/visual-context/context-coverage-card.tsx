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
import { useId, useState } from "react";
import { ArrowRightIcon, CaretDownIcon, ImageSquareIcon } from "@phosphor-icons/react";
import { useQuery } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { DEFAULT_PROJECT_BRANCH_NAME } from "@/lib/projects/branches/project-branch-name";
import { cn } from "@/lib/primitives/cn";
import type {
  ProjectVisualContextCoverageCounts,
  ProjectVisualContextCoverageResponse,
} from "@/lib/visual-context/project-screenshots.types";
import { List } from "@/components/ui/list";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Text, Title } from "@/components/ui/typography";
import { Meter, MeterSwatch } from "@/components/ui/meter";

import { contextCoverageCardMessages as messages } from "./context-coverage-card.messages";
import {
  buildContextCoverageEditorHref,
  CONTEXT_COVERAGE_COLLAPSED_FILE_COUNT,
  contextCoveragePercents,
} from "./context-coverage-model";

/** Prefix of every coverage query of a project, to refetch after bindings change. */
export const contextCoverageQueryKey = (organizationSlug: string, projectId: string) =>
  ["context-coverage", organizationSlug, projectId] as const;

export type ContextCoverage = ProjectVisualContextCoverageResponse["coverage"];

function CoverageBar({
  counts,
  label,
}: {
  counts: ProjectVisualContextCoverageCounts;
  label: string;
}) {
  const percents = contextCoveragePercents(counts);
  return (
    <Meter
      label={label}
      // Pending matches still need a review, so they don't count as covered.
      value={percents.covered}
      segments={[
        { value: percents.covered, tone: "positive" },
        { value: percents.pending, tone: "warning" },
      ]}
    />
  );
}

export function ContextCoverageCardView({
  organizationSlug,
  projectId,
  coverage,
  isError = false,
  compact = false,
}: {
  organizationSlug: string;
  projectId: string;
  coverage: ContextCoverage | null;
  isError?: boolean;
  compact?: boolean;
}) {
  const intl = useIntl();
  const titleId = useId();
  const fileListId = useId();
  const [filesOpen, setFilesOpen] = useState(false);
  const [showAllFiles, setShowAllFiles] = useState(false);

  if (isError) {
    return (
      <Text size="small" wrapStyle="pretty" tone="subtle">
        <FormattedMessage {...messages.loadError} />
      </Text>
    );
  }
  if (!coverage || coverage.totalStrings === 0) {
    return null;
  }

  const percents = contextCoveragePercents(coverage);
  const href = (state: "without" | "auto_only", sourcePath?: string | null) =>
    buildContextCoverageEditorHref({
      organizationSlug,
      projectId,
      branch: coverage.branch,
      state,
      sourcePath,
    });
  const files = showAllFiles
    ? coverage.files
    : coverage.files.slice(0, CONTEXT_COVERAGE_COLLAPSED_FILE_COUNT);
  const canExpand = coverage.files.length > CONTEXT_COVERAGE_COLLAPSED_FILE_COUNT;
  const barLabel = intl.formatMessage(messages.barLabel);

  return (
    <section
      aria-labelledby={titleId}
      className={cn(
        "flex flex-col gap-3 rounded-xl border border-border px-4 py-3",
        compact ? "bg-muted" : "bg-card",
      )}
    >
      {compact ? (
        <>
          <Row
            spacing="1.5u"
            spacingY="0.5u"
            alignY="center"
            wrap="wrap"
            constrainChildren={false}
            width="auto"
          >
            <Title tagName="h2" id={titleId} size="xxsmall">
              <FormattedMessage {...messages.screenshotTitle} />
            </Title>
            <span className="text-2xl font-semibold tracking-tight tabular-nums">
              {intl.formatNumber(percents.covered / 100, { style: "percent" })}
            </span>
            <Text tagName="span" size="small" tone="subtle">
              <FormattedMessage
                {...messages.screenshotSummary}
                values={{
                  covered: coverage.coveredStrings,
                  total: coverage.totalStrings,
                }}
              />
            </Text>
            {coverage.files.length > 0 ? (
              <Button
                className="ms-auto"
                variant="ghost"
                size="sm"
                aria-expanded={filesOpen}
                aria-controls={fileListId}
                onClick={() => setFilesOpen(!filesOpen)}
              >
                <FormattedMessage {...(filesOpen ? messages.filesHide : messages.filesToggle)} />
                <CaretDownIcon className={cn(filesOpen && "rotate-180")} />
              </Button>
            ) : null}
          </Row>
          <CoverageBar counts={coverage} label={barLabel} />
          <Row
            spacing="2u"
            spacingY="0.5u"
            alignY="center"
            wrap="wrap"
            constrainChildren={false}
            textSize="xsmall"
            textWeight="medium"
            width="auto"
          >
            <Box
              tagName="span"
              display="inline-flex"
              alignY="center"
              spacing="0.75u"
              textTone="subtle"
            >
              <MeterSwatch tone="positive" />
              <FormattedMessage
                {...messages.coveredLegend}
                values={{ count: coverage.coveredStrings }}
              />
            </Box>
            {coverage.pendingStrings > 0 ? (
              <Link
                href={href("auto_only")}
                className="inline-flex items-center gap-1.5 text-primary hover:underline"
              >
                <MeterSwatch tone="warning" />
                <FormattedMessage
                  {...messages.pendingLink}
                  values={{ count: coverage.pendingStrings }}
                />
                <ArrowRightIcon />
              </Link>
            ) : null}
            {coverage.uncoveredStrings > 0 ? (
              <Link
                href={href("without")}
                className="inline-flex items-center gap-1.5 text-primary hover:underline"
              >
                <span className="size-2 rounded-full bg-muted-foreground/40" />
                <FormattedMessage
                  {...messages.uncoveredLink}
                  values={{ count: coverage.uncoveredStrings }}
                />
                <ArrowRightIcon />
              </Link>
            ) : null}
          </Row>
        </>
      ) : (
        <Row spacing="1.5u" alignY="start" width="auto">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
            <ImageSquareIcon className="size-4" />
          </span>
          <Box display="flex" minWidth="0" flexSize="grow" flexDirection="column" spacing="0.75u">
            <Title tagName="h2" id={titleId} size="xxsmall" weight="medium" tone="content">
              <FormattedMessage {...messages.title} />
            </Title>
            <Text size="small" wrapStyle="pretty" tone="subtle">
              <FormattedMessage
                {...messages.summary}
                values={{
                  percent: intl.formatNumber(percents.covered / 100, { style: "percent" }),
                  covered: coverage.coveredStrings,
                  total: coverage.totalStrings,
                }}
              />
              {coverage.pendingStrings > 0 ? (
                <>
                  {" "}
                  <FormattedMessage
                    {...messages.pendingSummary}
                    values={{ count: coverage.pendingStrings }}
                  />
                </>
              ) : null}
            </Text>
            <CoverageBar counts={coverage} label={barLabel} />
            {coverage.uncoveredStrings > 0 || coverage.pendingStrings > 0 ? (
              <Row
                spacing="2u"
                spacingY="0.5u"
                alignY="center"
                wrap="wrap"
                constrainChildren={false}
                textSize="small"
              >
                {coverage.uncoveredStrings > 0 ? (
                  <Link href={href("without")} className="font-medium text-primary hover:underline">
                    <FormattedMessage
                      {...messages.uncoveredLink}
                      values={{ count: coverage.uncoveredStrings }}
                    />
                  </Link>
                ) : null}
                {coverage.pendingStrings > 0 ? (
                  <Link
                    href={href("auto_only")}
                    className="font-medium text-primary hover:underline"
                  >
                    <FormattedMessage
                      {...messages.pendingLink}
                      values={{ count: coverage.pendingStrings }}
                    />
                  </Link>
                ) : null}
              </Row>
            ) : null}
          </Box>
        </Row>
      )}
      {(compact ? coverage.files.length > 0 : coverage.files.length > 1) ? (
        <Box id={fileListId} hidden={compact && !filesOpen}>
          <Box
            display="flex"
            flexDirection="column"
            spacing="0.75u"
            border={compact ? "top" : undefined}
            paddingTop={compact ? "1u" : undefined}
          >
            <Text
              tagName="span"
              size="xxsmall"
              weight="medium"
              capitalization="label"
              tone="subtle"
            >
              <FormattedMessage {...messages.filesHeading} />
            </Text>
            <List spacing="0">
              {files.map((file) => {
                const filePercents = contextCoveragePercents(file);
                return (
                  <li
                    key={file.sourcePath ?? ""}
                    className="grid grid-cols-[minmax(0,1fr)_3rem] items-center gap-x-3 gap-y-1 border-t border-border-faint py-1.5 first:border-t-0 sm:grid-cols-[minmax(0,1fr)_8rem_3rem_9rem]"
                  >
                    <Text tagName="span" lineClamp={1} font="mono" size="small" tone="content">
                      {file.sourcePath ?? intl.formatMessage(messages.noFile)}
                    </Text>
                    <Box tagName="span" hideBelow="small" display="block">
                      <CoverageBar counts={file} label={barLabel} />
                    </Box>
                    <Text
                      tagName="span"
                      alignment="end"
                      font="mono"
                      size="small"
                      numeric="tabular"
                      tone="subtle"
                    >
                      {intl.formatNumber(filePercents.covered / 100, { style: "percent" })}
                    </Text>
                    <span className="col-span-2 flex flex-wrap gap-x-2 text-sm sm:col-span-1 sm:justify-end">
                      {compact && file.pendingStrings > 0 && file.sourcePath ? (
                        <Link
                          href={href("auto_only", file.sourcePath)}
                          className="font-medium text-primary hover:underline"
                        >
                          <FormattedMessage
                            {...messages.pendingLink}
                            values={{ count: file.pendingStrings }}
                          />
                        </Link>
                      ) : null}
                      {file.uncoveredStrings === 0 && file.pendingStrings === 0 ? (
                        <Text tagName="span" tone="subtle" size="inherit">
                          <FormattedMessage {...messages.fileComplete} />
                        </Text>
                      ) : file.uncoveredStrings > 0 && file.sourcePath ? (
                        <Link
                          href={href("without", file.sourcePath)}
                          className="font-medium text-primary hover:underline"
                        >
                          <FormattedMessage
                            {...messages.fileUncoveredLink}
                            values={{ count: file.uncoveredStrings }}
                          />
                        </Link>
                      ) : null}
                    </span>
                  </li>
                );
              })}
            </List>
            {canExpand ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                width="content"
                onClick={() => setShowAllFiles((current) => !current)}
              >
                {showAllFiles ? (
                  <FormattedMessage {...messages.showFewerFiles} />
                ) : (
                  <FormattedMessage
                    {...messages.showAllFiles}
                    values={{ count: coverage.files.length }}
                  />
                )}
              </Button>
            ) : null}
          </Box>
        </Box>
      ) : null}
    </section>
  );
}

/**
 * How many of a native project's strings have a screenshot, with links that open the editor
 * on the strings that still need one. Renders nothing while loading or when there are no strings.
 */
export function ContextCoverageCard({
  organizationSlug,
  projectId,
  branch = DEFAULT_PROJECT_BRANCH_NAME,
  compact = false,
}: {
  organizationSlug: string;
  projectId: string;
  branch?: string;
  compact?: boolean;
}) {
  const { client } = useGoSvcClient();
  const coverageQuery = useQuery({
    queryKey: [...contextCoverageQueryKey(organizationSlug, projectId), branch],
    staleTime: 30_000,
    queryFn: ({ signal }) =>
      client.cat.visualContextCoverage(organizationSlug, projectId, { branch }, { signal }),
  });

  return (
    <ContextCoverageCardView
      organizationSlug={organizationSlug}
      projectId={projectId}
      coverage={coverageQuery.data?.coverage ?? null}
      isError={coverageQuery.isError}
      compact={compact}
    />
  );
}
