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
import { useId, useState } from "react";
import { FormattedDate, FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { useFailureNotice } from "@/components/ui/failure-notice";
import { LoadError } from "@/components/ui/load-error";
import { StatusBadge, type StatusKind } from "@/components/ui/status-badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Box } from "@/components/ui/layout/box";
import { Grid, type GridTemplate } from "@/components/ui/layout/grid";
import { Row } from "@/components/ui/layout/row";
import { Progress } from "@/components/ui/progress";
import { Spinner } from "@/components/ui/spinner";
import { List, ListItem } from "@/components/ui/list";
import { Text, Title, TypographyP } from "@/components/ui/typography";
import { isLiveDomainResearchId } from "@/lib/domains/research-prototype";
import {
  LOCALISATION_DEEP_AUDIT_DEFAULT_PAGE_LIMIT,
  type LocalisationDeepAuditRunListItem,
  type LocalisationDeepAuditStatus,
} from "@/lib/localisation-audit/deep/types";
import type { LocalisationAuditDimension } from "@/lib/localisation-audit/types";

import { DomainAuditFindings } from "./domain-audit-findings";
import { domainAuditViewMessages as messages } from "./domain-audit-view.messages";
import { DomainResearchEmpty } from "./domain-research-empty";
import {
  isDeepAuditInFlight,
  useDeepAuditActions,
  useDomainDeepAudits,
} from "./use-domain-deep-audits";

const DIMENSIONS: Array<{ key: LocalisationAuditDimension; label: MessageDescriptor }> = [
  { key: "technical", label: messages.dimensionTechnical },
  { key: "linguistic", label: messages.dimensionLinguistic },
  { key: "contextual", label: messages.dimensionContextual },
  { key: "visual", label: messages.dimensionVisual },
];

function statusMessage(status: LocalisationDeepAuditStatus) {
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

function statusKind(status: LocalisationDeepAuditStatus): StatusKind {
  if (status === "succeeded") return "done";
  if (status === "failed") return "failed";
  if (status === "cancelled") return "stopped";
  return status === "queued" ? "queued" : "running";
}

function AuditStatusBadge({ status }: { status: LocalisationDeepAuditStatus }) {
  return (
    <StatusBadge status={statusKind(status)}>
      <FormattedMessage {...statusMessage(status)} />
    </StatusBadge>
  );
}

function Metric({ label, value }: { label: MessageDescriptor; value: string }) {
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

function RunProgress({ run }: { run: LocalisationDeepAuditRunListItem }) {
  const labelId = useId();
  const discovered = Math.max(run.pagesDiscovered, run.pagesRendered);
  const percent = discovered > 0 ? Math.round((run.pagesRendered / discovered) * 100) : 0;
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

function RunSummary({ run }: { run: LocalisationDeepAuditRunListItem }) {
  const intl = useIntl();
  const format = (value: number | null | undefined) =>
    value == null ? "–" : intl.formatNumber(value);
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
  runs: LocalisationDeepAuditRunListItem[];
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
                    <FormattedDate value={run.createdAt} dateStyle="medium" timeStyle="short" />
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

export function DomainAuditView({
  organizationSlug,
  linkedDomainId,
  canRun,
}: {
  organizationSlug: string;
  linkedDomainId: string;
  canRun: boolean;
}) {
  const intl = useIntl();
  const startFailure = useFailureNotice();
  const cancelFailure = useFailureNotice();
  const live = isLiveDomainResearchId(linkedDomainId);
  const runsQuery = useDomainDeepAudits({ organizationSlug, linkedDomainId, enabled: live });
  const { start, cancel } = useDeepAuditActions({ organizationSlug, linkedDomainId });
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);

  if (!live) {
    return (
      <DomainResearchEmpty
        title={<FormattedMessage {...messages.prototypeTitle} />}
        description={<FormattedMessage {...messages.prototypeDescription} />}
      />
    );
  }
  if (runsQuery.isPending) {
    return <Spinner />;
  }
  if (runsQuery.isError) {
    return (
      <LoadError
        title={<FormattedMessage {...messages.loadError} />}
        onRetry={() => void runsQuery.refetch()}
      />
    );
  }

  const runs = runsQuery.data;
  const latest = runs[0] ?? null;
  const inFlight = latest && isDeepAuditInFlight(latest.status) ? latest : null;
  const selected =
    runs.find((run) => run.id === selectedRunId && run.status === "succeeded") ??
    runs.find((run) => run.status === "succeeded") ??
    null;

  const runAudit = () => {
    startFailure.clear();
    start.mutate(undefined, {
      onError: (error) => startFailure.show(intl.formatMessage(messages.startFailed), error),
    });
  };
  const cancelRun = (runId: string) => {
    cancelFailure.clear();
    cancel.mutate(runId, {
      onError: (error) => cancelFailure.show(intl.formatMessage(messages.cancelFailed), error),
    });
  };

  const runButton = canRun ? (
    <Button size="sm" onClick={runAudit} disabled={start.isPending || inFlight !== null}>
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
                pageLimit: latest?.pageLimit ?? LOCALISATION_DEEP_AUDIT_DEFAULT_PAGE_LIMIT,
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
              {canRun ? (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={cancel.isPending}
                  onClick={() => cancelRun(inFlight.id)}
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
          <DomainAuditFindings
            key={selected.id}
            organizationSlug={organizationSlug}
            linkedDomainId={linkedDomainId}
            run={selected}
          />
        </>
      ) : null}

      {runs.length > 0 ? (
        <RunHistory runs={runs} selectedId={selected?.id ?? null} onSelect={setSelectedRunId} />
      ) : null}
    </Box>
  );
}
