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
import { LoadingRows } from "@/components/ui/loading-shapes";
import { StatusBadge } from "@/components/ui/status-badge";
import { StatusDot, type StatusDotTone } from "@/components/ui/status-dot";
import { useMemo, useState } from "react";
import type { QaSegmentHistoryPage } from "./check-history-page";
import { FormattedMessage, useIntl, type IntlShape } from "react-intl";

import { List } from "@/components/ui/list";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { LoadError } from "@/components/ui/load-error";
import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/typography";
import { EmptyDescription } from "@/components/ui/empty";
import { NothingFound } from "@/components/ui/nothing-found";
import { formatTimestamp } from "@/lib/time-zone/format-timestamp";
import type { QaSegmentHistoryRun } from "./check-history-page";
import type { QaRunSource } from "./check-history-page";

import {
  buildQaHistoryTimeline,
  checkTypeForRevisionCheckId,
  filterQaHistory,
  type QaHistoryEntry,
  type QaHistoryFilter,
  type QaHistoryVersion,
} from "./check-history";
import { contentEditorQaHistoryMessages as messages } from "./check-history.messages";

const SOURCE_MESSAGES = {
  scheduled: messages.sourceScheduled,
  manual: messages.sourceManual,
  workflow: messages.sourceWorkflow,
  agent: messages.sourceAgent,
} satisfies Record<QaRunSource, (typeof messages)[keyof typeof messages]>;

const FILTERS: { value: QaHistoryFilter; message: (typeof messages)[keyof typeof messages] }[] = [
  { value: "all", message: messages.filterAll },
  { value: "issues", message: messages.filterIssues },
  { value: "reviews", message: messages.filterReviews },
];

type CheckLabel = (checkType: string) => string;

type Tone = "positive" | "warn" | "critical" | "neutral";

const DOT_TONES: Record<Tone, StatusDotTone> = {
  positive: "success",
  warn: "warning",
  critical: "destructive",
  neutral: "neutral",
};

function formatAt(intl: IntlShape, at: string) {
  return formatTimestamp(at, intl);
}

function runTone(run: QaSegmentHistoryRun): Tone {
  if (run.coverage === "passed") return "positive";
  if (run.coverage === "not_checked") return "neutral";
  const open = run.findings.filter((finding) => finding.status === "open");
  if (open.some((finding) => finding.severity === "error")) return "critical";
  return open.length > 0 ? "warn" : "neutral";
}

function TimelineItem({
  tone,
  title,
  at,
  children,
}: {
  tone: Tone;
  title: React.ReactNode;
  at: string;
  children?: React.ReactNode;
}) {
  const intl = useIntl();
  return (
    <li className="relative flex gap-2 pb-3 last:pb-0">
      <StatusDot tone={DOT_TONES[tone]} align="text" />
      <Box display="flex" minWidth="0" flexSize="grow" flexDirection="column" spacing="0.25u">
        <Row
          spacing="1u"
          spacingY="0"
          alignX="spaceBetween"
          alignY="baseline"
          wrap="wrap"
          constrainChildren={false}
          width="auto"
        >
          <Text size="small" weight="medium" tone="content">
            {title}
          </Text>
          <Text size="xsmall" tone="subtle">
            <time dateTime={at}>{formatAt(intl, at)}</time>
          </Text>
        </Row>
        {children}
      </Box>
    </li>
  );
}

function RunEntry({
  entry,
  checkLabel,
}: {
  entry: Extract<QaHistoryEntry, { kind: "run" }>;
  checkLabel: CheckLabel;
}) {
  const intl = useIntl();
  const { run, repeats } = entry;
  const source = intl.formatMessage(SOURCE_MESSAGES[run.source] ?? messages.sourceManual);
  const title =
    run.coverage === "issues" ? (
      <FormattedMessage {...messages.runIssues} values={{ source, count: run.findings.length }} />
    ) : run.coverage === "passed" ? (
      <FormattedMessage {...messages.runPassed} values={{ source }} />
    ) : run.notCheckedReason === "could_not_check" ? (
      <FormattedMessage {...messages.runNotCheckedFailed} values={{ source }} />
    ) : run.notCheckedReason === "not_created" ? (
      <FormattedMessage {...messages.runNotCheckedNew} values={{ source }} />
    ) : (
      <FormattedMessage {...messages.runNotCheckedScope} values={{ source }} />
    );
  const oldest = repeats.at(-1);

  return (
    <TimelineItem tone={runTone(run)} title={title} at={run.startedAt}>
      {run.findings.length > 0 ? (
        <List spacing="0.5u">
          {run.findings.map((finding) => (
            <Row
              tagName="li"
              key={finding.id}
              spacing="1u"
              alignY="center"
              wrap="wrap"
              constrainChildren={false}
              width="auto"
            >
              <Text
                decoration={finding.status === "open" ? undefined : "line-through"}
                size="xsmall"
                tone={finding.status === "open" ? "content" : "subtle"}
              >
                {checkLabel(finding.checkType)}
              </Text>
              {finding.status === "ignored" ? (
                <StatusBadge status="stopped">
                  <FormattedMessage {...messages.findingIgnored} />
                </StatusBadge>
              ) : finding.status === "resolved" ? (
                <StatusBadge status="done">
                  <FormattedMessage {...messages.findingResolved} />
                </StatusBadge>
              ) : null}
              <Box width="full">
                <Text size="small" tone="content" lineClamp={2}>
                  {finding.message}
                </Text>
              </Box>
            </Row>
          ))}
        </List>
      ) : null}
      {oldest ? (
        <Text size="xsmall" tone="subtle">
          <FormattedMessage
            {...messages.runRepeats}
            values={{ count: repeats.length, date: formatAt(intl, oldest.startedAt) }}
          />
        </Text>
      ) : null}
    </TimelineItem>
  );
}

function SaveCheckEntry({
  entry,
  checkLabel,
}: {
  entry: Extract<QaHistoryEntry, { kind: "save_check" }>;
  checkLabel: CheckLabel;
}) {
  const intl = useIntl();
  const { check } = entry;
  if (!check) {
    return (
      <TimelineItem
        tone="neutral"
        title={<FormattedMessage {...messages.saveNotChecked} />}
        at={entry.at}
      />
    );
  }
  const failures = [...check.failed, ...(check.editorReported ?? [])];
  const count = failures.length;
  const title =
    check.checkedBy === "job" ? (
      count > 0 ? (
        <FormattedMessage {...messages.jobIssues} values={{ count }} />
      ) : (
        <FormattedMessage {...messages.jobPassed} />
      )
    ) : count === 0 ? (
      <FormattedMessage {...messages.savePassed} />
    ) : check.overridden ? (
      <FormattedMessage {...messages.saveOverridden} values={{ count }} />
    ) : (
      <FormattedMessage {...messages.saveIssues} values={{ count }} />
    );
  const labels = [
    ...new Set(failures.map((failure) => checkLabel(checkTypeForRevisionCheckId(failure.id)))),
  ];
  const tone: Tone =
    count === 0
      ? "positive"
      : failures.some((failure) => failure.status === "fail")
        ? "critical"
        : "warn";

  return (
    <TimelineItem tone={tone} title={title} at={entry.at}>
      {labels.length > 0 ? (
        <Text size="xsmall" tone="subtle">
          {intl.formatList(labels, { type: "unit" })}
        </Text>
      ) : null}
    </TimelineItem>
  );
}

function ReviewEntry({
  entry,
  checkLabel,
}: {
  entry: Extract<QaHistoryEntry, { kind: "review" }>;
  checkLabel: CheckLabel;
}) {
  const intl = useIntl();
  const { finding } = entry;
  return (
    <TimelineItem
      tone="neutral"
      at={entry.at}
      title={
        <FormattedMessage
          {...messages.reviewIgnored}
          values={{
            reviewer: finding.reviewedBy ?? intl.formatMessage(messages.someone),
            check: checkLabel(finding.checkType),
          }}
        />
      }
    >
      {finding.ignoreReason ? (
        <Text size="small" tone="content">
          <FormattedMessage {...messages.ignoreReason} values={{ reason: finding.ignoreReason }} />
        </Text>
      ) : null}
    </TimelineItem>
  );
}

function VersionGroup({
  version,
  isCurrent,
  olderHidden,
  checkLabel,
}: {
  version: QaHistoryVersion;
  isCurrent: boolean;
  /** The plan doesn't show every version, so scans without one may belong to those. */
  olderHidden: boolean;
  checkLabel: CheckLabel;
}) {
  const intl = useIntl();
  const { revision } = version;
  return (
    <Rows tagName="section" spacing="1u">
      <Box
        tagName="header"
        display="flex"
        flexDirection="column"
        spacing="0.25u"
        border="bottom"
        paddingBottom="0.5u"
      >
        <Text size="xsmall" weight="medium" tone="subtle" capitalization="uppercase">
          {revision ? (
            <FormattedMessage
              {...(isCurrent ? messages.currentVersion : messages.earlierVersion)}
            />
          ) : (
            <FormattedMessage
              {...(olderHidden ? messages.olderVersions : messages.beforeVersions)}
            />
          )}
        </Text>
        {revision ? (
          <>
            <Text size="small" tone="content" lineClamp={2} breakBehavior="word">
              {revision.text || intl.formatMessage(messages.emptyText)}
            </Text>
            <Text size="xsmall" tone="subtle">
              <FormattedMessage
                {...messages.versionBy}
                values={{
                  actor: revision.actor ?? intl.formatMessage(messages.someone),
                  date: formatAt(intl, revision.createdAt),
                }}
              />
            </Text>
          </>
        ) : null}
      </Box>
      <List ordered spacing="0">
        {version.entries.map((entry) =>
          entry.kind === "run" ? (
            <RunEntry key={`run:${entry.run.id}`} entry={entry} checkLabel={checkLabel} />
          ) : entry.kind === "save_check" ? (
            <SaveCheckEntry
              key={`save:${entry.revision.id}`}
              entry={entry}
              checkLabel={checkLabel}
            />
          ) : (
            <ReviewEntry key={`review:${entry.finding.id}`} entry={entry} checkLabel={checkLabel} />
          ),
        )}
      </List>
    </Rows>
  );
}

/** The pages of a string's history, as the app loads them. */
export interface CheckHistoryState {
  /** Undefined until the first page is there. */
  pages: readonly QaSegmentHistoryPage[] | undefined;
  isPending: boolean;
  isError: boolean;
  hasMore: boolean;
  isLoadingMore: boolean;
  onLoadMore: () => void;
  onRetry: () => void;
}

/**
 * A string's QA history in one locale, grouped by translation version: published scans, the
 * checks run when each version was saved, and issues reviewers ignored.
 */
export function CheckHistory({
  history,
  olderNotice,
  checkLabel,
}: {
  history: CheckHistoryState;
  /** Why older versions don't show, at the end of the list. Left out when all of them do. */
  olderNotice?: React.ReactNode;
  /** The name of a check, such as "Placeholders". */
  checkLabel: (checkType: string) => string;
}) {
  const intl = useIntl();
  const [filter, setFilter] = useState<QaHistoryFilter>("all");

  const versions = useMemo(
    () => (history.pages ? buildQaHistoryTimeline(history.pages) : []),
    [history.pages],
  );
  const visible = useMemo(() => filterQaHistory(versions, filter), [versions, filter]);
  const olderHidden = history.pages?.some((page) => page.olderHidden) ?? false;
  const currentRevisionId = versions.find((version) => version.revision)?.revision?.id;

  let body: React.ReactNode;
  if (history.isPending) {
    body = (
      <LoadingRows label={<FormattedMessage {...messages.loading} />} density="two-lines" flush />
    );
  } else if (history.isError) {
    body = (
      <LoadError
        size="compact"
        title={<FormattedMessage {...messages.loadError} />}
        onRetry={() => history.onRetry()}
      />
    );
  } else if (versions.length === 0) {
    body = (
      <Text size="small" tone="subtle">
        <FormattedMessage {...messages.empty} />
      </Text>
    );
  } else {
    body = (
      <Rows spacing="2u">
        {visible.length === 0 ? (
          <NothingFound
            things="checks"
            size="compact"
            isFiltered
            onClearFilters={() => setFilter("all")}
            details={
              history.hasMore ? (
                <EmptyDescription>
                  <FormattedMessage {...messages.olderNotLoaded} />
                </EmptyDescription>
              ) : null
            }
          />
        ) : (
          visible.map((version) => (
            <VersionGroup
              key={version.revision?.id ?? "before"}
              version={version}
              checkLabel={checkLabel}
              olderHidden={olderHidden}
              isCurrent={Boolean(version.revision && version.revision.id === currentRevisionId)}
            />
          ))
        )}
        {history.hasMore ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            selfAlign="center"
            onClick={() => history.onLoadMore()}
            pending={history.isLoadingMore}
          >
            <FormattedMessage {...messages.loadMore} />
          </Button>
        ) : (
          olderNotice
        )}
      </Rows>
    );
  }

  return (
    <Rows tagName="section" spacing="1u" data-qa-history>
      <Row spacing="1u" alignX="spaceBetween" alignY="center">
        <Text size="small" weight="medium" tone="content">
          <FormattedMessage {...messages.title} />
        </Text>
        <Row
          role="group"
          aria-label={intl.formatMessage(messages.filterLabel)}
          spacing="0.25u"
          alignY="center"
          width="auto"
        >
          {FILTERS.map((option) => (
            <Button
              key={option.value}
              type="button"
              size="xs"
              variant={filter === option.value ? "secondary" : "ghost"}
              aria-pressed={filter === option.value}
              onClick={() => setFilter(option.value)}
            >
              <FormattedMessage {...option.message} />
            </Button>
          ))}
        </Row>
      </Row>
      {body}
    </Rows>
  );
}
