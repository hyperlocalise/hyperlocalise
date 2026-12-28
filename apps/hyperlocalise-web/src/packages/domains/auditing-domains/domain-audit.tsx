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
import { NoValue } from "@/components/ui/no-value";
import { Fragment, useId, useState, type ReactNode } from "react";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { useFailureNotice } from "@/components/ui/failure-notice";
import { StatusBadge, type StatusKind } from "@/components/ui/status-badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Box } from "@/components/ui/layout/box";
import { Grid, type GridTemplate } from "@/components/ui/layout/grid";
import { Row } from "@/components/ui/layout/row";
import { Progress } from "@/components/ui/progress";
import { List, ListItem } from "@/components/ui/list";
import { Text, Title, TypographyP } from "@/components/ui/typography";
import { useAction } from "@/hooks/use-action";
import { DomainResearchEmpty } from "@/packages/domains/researching-domains/domain-research-empty";
import { percentOf } from "@/lib/primitives/percent-done";

import {
  isDeepAuditInFlight,
  type DomainAuditRun,
  type DomainAuditStatus,
} from "./domain-audit-run";
import { domainAuditMessages as messages } from "./domain-audit.messages";
import { ExactTime } from "@/components/ui/relative-time";

type Dimension = keyof NonNullable<DomainAuditRun["dimensionScores"]>;

const DIMENSIONS: Array<{ key: Dimension; label: MessageDescriptor }> = [
  { key: "technical", label: messages.dimensionTechnical },
  { key: "linguistic", label: messages.dimensionLinguistic },
  { key: "contextual", label: messages.dimensionContextual },
  { key: "visual", label: messages.dimensionVisual },
];

function statusMessage(status: DomainAuditStatus) {
  switch (status) {
    case "queued":
      return messages.statusQueued;
    case "crawling":
      return messages.statusCrawling;
    case "scoring":
      return messages.statusScoring;
    case "succeeded":
      return messages.statusSucceeded;
    case "failed":
      return messages.statusFailed;
    default:
      return messages.statusCancelled;
  }
}

function statusKind(status: DomainAuditStatus): StatusKind {
  if (status === "succeeded") return "done";
  if (status === "failed") return "failed";
  if (status === "cancelled") return "stopped";
  return status === "queued" ? "queued" : "running";
}

function AuditStatusBadge({ status }: { status: DomainAuditStatus }) {
  return (
    <StatusBadge status={statusKind(status)}>
      <FormattedMessage {...statusMessage(status)} />
    </StatusBadge>
  );
}

function Metric({ label, value }: { label: MessageDescriptor; value: ReactNode }) {
  return (
    <Box display="grid" spacing="0.25u">
      <TypographyP size="small" tone="subtle">
        <FormattedMessage {...label} />
      </TypographyP>
      <Text tagName="span" size="xlarge" weight="semibold" numeric="tabular">
        {value}
      </Text>
    </Box>
  );
}

function RunProgress({ run }: { run: DomainAuditRun }) {
  const labelId = useId();
  const discovered = Math.max(run.pagesDiscovered, run.pagesRendered);
  const percent = Math.floor(percentOf(run.pagesRendered, discovered));
  return (
    <Box display="grid" spacing="1u">
      <Progress value={run.status === "scoring" ? 100 : percent} aria-labelledby={labelId} />
      <TypographyP id={labelId} size="small" tone="subtle">
        <FormattedMessage
          {...messages.progress}
          values={{ rendered: run.pagesRendered, discovered }}
        />
      </TypographyP>
    </Box>
  );
}

/** The score, six dimensions and the page count on one line. */
const METRIC_COLUMNS: GridTemplate = ["1fr", "1fr", "1fr", "1fr", "1fr", "1fr", "1fr", "1fr"];

function RunSummary({ run }: { run: DomainAuditRun }) {
  const intl = useIntl();
  const format = (value: number | null | undefined) =>
    value == null ? <NoValue /> : intl.formatNumber(value);
  return (
    <Card size="sm">
      <CardContent spacing="2u">
        <Grid columns={{ base: 2, small: 4, large: METRIC_COLUMNS }} spacing="2u">
          <Metric label={messages.scoreLabel} value={format(run.score)} />
          {DIMENSIONS.map((dimension) => (
            <Metric
              key={dimension.key}
              label={dimension.label}
              value={format(run.dimensionScores?.[dimension.key])}
            />
          ))}
          <Metric label={messages.pagesLabel} value={format(run.pagesRendered)} />
        </Grid>
        <Box display="grid" spacing="0.5u">
          <TypographyP size="small" weight="medium">
            <FormattedMessage {...messages.diffTitle} />
          </TypographyP>
          <TypographyP size="small" tone="subtle">
            {run.diff ? (
              <FormattedMessage {...messages.diffSummary} values={run.diff} />
            ) : (
              <FormattedMessage {...messages.diffFirstRun} />
            )}
          </TypographyP>
        </Box>
      </CardContent>
    </Card>
  );
}

function RunHistory({
  runs,
  selectedId,
  onSelect,
}: {
  runs: readonly DomainAuditRun[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  return (
    <Card size="sm">
      <CardContent spacing="1u">
        <Title tagName="h2" typographyRole="card-title">
          <FormattedMessage {...messages.runsTitle} />
        </Title>
        <List variant="divided" density="compact">
          {runs.map((run) => (
            <ListItem key={run.id}>
              <Row
                spacing="1.5u"
                alignX="spaceBetween"
                alignY="center"
                wrap="wrap"
                constrainChildren={false}
              >
                <Row
                  spacing="1.5u"
                  alignY="center"
                  wrap="wrap"
                  constrainChildren={false}
                  textSize="small"
                  width="auto"
                >
                  <Text tagName="span" numeric="tabular" size="inherit">
                    <ExactTime value={run.createdAt} />
                  </Text>
                  <AuditStatusBadge status={run.status} />
                  {run.score != null ? (
                    <Text tagName="span" tone="subtle" size="inherit">
                      <FormattedMessage {...messages.runScore} values={{ score: run.score }} />
                    </Text>
                  ) : null}
                  <Text tagName="span" tone="subtle" size="inherit">
                    <FormattedMessage
                      {...messages.runPages}
                      values={{ count: run.pagesRendered }}
                    />
                  </Text>
                  {run.diff ? (
                    <Text tagName="span" tone="subtle" size="inherit">
                      <FormattedMessage {...messages.diffSummary} values={run.diff} />
                    </Text>
                  ) : null}
                </Row>
                {run.status === "succeeded" ? (
                  run.id === selectedId ? (
                    <TypographyP size="small" tone="subtle">
                      <FormattedMessage {...messages.viewingRun} />
                    </TypographyP>
                  ) : (
                    <Button size="sm" variant="ghost" onClick={() => onSelect(run.id)}>
                      <FormattedMessage {...messages.viewRun} />
                    </Button>
                  )
                ) : null}
              </Row>
            </ListItem>
          ))}
        </List>
      </CardContent>
    </Card>
  );
}

/** A domain's audits: the one that runs now, the last result, and every run before it. */
export function DomainAudit({
  runs,
  defaultPageLimit,
  onRun,
  onCancel,
  renderFindings,
}: {
  /** The newest first. */
  runs: readonly DomainAuditRun[];
  /** How many pages the first run will crawl. */
  defaultPageLimit: number;
  /** Left out for people who may not run an audit. Done once the new run is in the list. */
  onRun?: () => Promise<unknown>;
  /** Left out for people who may not run an audit. */
  onCancel?: (runId: string) => Promise<unknown>;
  /** The findings of the run people look at, such as `AuditFindings`. */
  renderFindings: (run: DomainAuditRun) => ReactNode;
}) {
  const intl = useIntl();
  const startFailure = useFailureNotice();
  const cancelFailure = useFailureNotice();
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);
  const start = useAction({
    onStart: startFailure.clear,
    run: async () => onRun?.(),
    onFail: (_input, error) => startFailure.show(intl.formatMessage(messages.startFailed), error),
  });
  const cancel = useAction({
    onStart: cancelFailure.clear,
    run: async (runId: string) => onCancel?.(runId),
    onFail: (_runId, error) => cancelFailure.show(intl.formatMessage(messages.cancelFailed), error),
  });

  const latest = runs[0] ?? null;
  const inFlight = latest && isDeepAuditInFlight(latest.status) ? latest : null;
  const selected =
    runs.find((run) => run.id === selectedRunId && run.status === "succeeded") ??
    runs.find((run) => run.status === "succeeded") ??
    null;

  const runButton = onRun ? (
    <Button
      size="sm"
      onClick={() => start.start(undefined)}
      disabled={start.isPending || inFlight !== null}
    >
      <FormattedMessage {...messages.runAudit} />
    </Button>
  ) : null;

  return (
    <Box display="grid" spacing="3u">
      <Row
        spacing="1.5u"
        alignX="spaceBetween"
        alignY="start"
        wrap="wrap"
        constrainChildren={false}
        width="auto"
      >
        <Box display="grid" maxWidth="article" spacing="0.5u">
          <Title tagName="h2" typographyRole="section-title">
            <FormattedMessage {...messages.title} />
          </Title>
          <TypographyP size="small" tone="subtle">
            <FormattedMessage
              {...messages.intro}
              values={{
                pageLimit: latest?.pageLimit ?? defaultPageLimit,
              }}
            />
          </TypographyP>
        </Box>
        {runs.length > 0 ? runButton : null}
      </Row>
      {startFailure.notice}

      {inFlight ? (
        <Card size="sm">
          <CardContent spacing="1.5u">
            <Row
              spacing="1.5u"
              alignX="spaceBetween"
              alignY="center"
              wrap="wrap"
              constrainChildren={false}
              width="auto"
            >
              <AuditStatusBadge status={inFlight.status} />
              {onCancel ? (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={cancel.isPending}
                  onClick={() => cancel.start(inFlight.id)}
                >
                  <FormattedMessage {...messages.cancelRun} />
                </Button>
              ) : null}
            </Row>
            {cancelFailure.notice}
            <RunProgress run={inFlight} />
          </CardContent>
        </Card>
      ) : null}

      {latest?.status === "failed" || latest?.status === "cancelled" ? (
        <Card size="sm">
          <CardContent spacing="0.5u">
            <TypographyP size="small" weight="medium">
              <FormattedMessage {...messages.failedTitle} />
            </TypographyP>
            <TypographyP size="small" tone="subtle">
              {latest.status === "cancelled" ? (
                <FormattedMessage {...messages.cancelledDescription} />
              ) : (
                latest.errorMessage
              )}
            </TypographyP>
          </CardContent>
        </Card>
      ) : null}

      {runs.length === 0 ? (
        <DomainResearchEmpty
          firstUse
          title={<FormattedMessage {...messages.emptyTitle} />}
          description={<FormattedMessage {...messages.emptyDescription} />}
          action={runButton}
        />
      ) : null}

      {selected ? (
        <>
          <RunSummary run={selected} />
          <Fragment key={selected.id}>{renderFindings(selected)}</Fragment>
        </>
      ) : null}

      {runs.length > 0 ? (
        <RunHistory runs={runs} selectedId={selected?.id ?? null} onSelect={setSelectedRunId} />
      ) : null}
    </Box>
  );
}
