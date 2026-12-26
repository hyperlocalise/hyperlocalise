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
import { InfoIcon } from "@phosphor-icons/react";
import type { ReactNode } from "react";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Column } from "@/components/ui/layout/column";
import { Grid } from "@/components/ui/layout/grid";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { List, ListItem } from "@/components/ui/list";
import { Meter, type MeterTone } from "@/components/ui/meter";
import { Text, Title } from "@/components/ui/typography";

import { CaptureFrame } from "../showing-markets/capture-frame";
import {
  priorityOf,
  rankFindings,
  scoreLabel,
  scoredMarkets,
  type UxAudit,
  type UxAuditMarketFinding,
  type UxAuditScoredMarket,
  type UxAuditScoreLabel,
} from "../ux-audit";
import { uxAuditMessages as messages } from "../ux-audit.messages";
import { PriorityIcon, PriorityName } from "./priority";
import type { ProblemActions } from "./problem-page";

/** Parts of the report that show once the app has them. */
export type ReportExtras = {
  /** Opens the visitor numbers, which say what a problem could be worth. */
  onAddNumbers?: () => void;
  /** Adds the checkout to the next audit. */
  onAddCheckout?: () => void;
  technicalChecks?: { passed: number; toFix: number; biggest: string | null; onOpen: () => void };
};

const TOP_PROBLEM_COUNT = 5;

const SCORES: Record<UxAuditScoreLabel, { name: MessageDescriptor; tone: MeterTone }> = {
  poor: { name: messages.scorePoor, tone: "critical" },
  needs_work: { name: messages.scoreNeedsWork, tone: "warning" },
  good: { name: messages.scoreGood, tone: "positive" },
};

function ScoreRow({ market, score }: UxAuditScoredMarket) {
  const { name, tone } = SCORES[scoreLabel(score)];
  return (
    <ListItem>
      <Row spacing="1.5u" alignY="center">
        <Column alignY="center" width="5.5rem">
          <Text size="small" weight="medium" lineClamp={1}>
            {market.name}
          </Text>
        </Column>
        <Column alignY="center" width="fluid">
          <Meter value={score} max={100} tone={tone} size="large" />
        </Column>
        <Column alignY="center" width="2rem">
          <Text size="small" weight="semibold" numeric="tabular" alignment="end">
            {score}
          </Text>
        </Column>
        <Column alignY="center" width="5rem">
          <Text size="xsmall" tone="subtle">
            <FormattedMessage {...name} />
          </Text>
        </Column>
      </Row>
    </ListItem>
  );
}

/** A title with a line under it, and a button at the end. */
function NoteRow({
  title,
  description,
  action,
}: {
  title: ReactNode;
  description: ReactNode;
  action: ReactNode;
}) {
  return (
    <Row spacing="2u" spacingY="1u" alignX="spaceBetween" alignY="center" wrap="wrap">
      <Column width="fluid" minWidth="14rem">
        <Text size="small" weight="medium">
          {title}
        </Text>
        <Text size="small" tone="subtle" wrapStyle="pretty">
          {description}
        </Text>
      </Column>
      {action}
    </Row>
  );
}

function BiggestProblem({
  shown: { finding, market },
  onOpen,
  onCreateIssue,
}: {
  shown: UxAuditMarketFinding;
  onOpen: () => void;
  onCreateIssue?: ProblemActions["onCreateIssue"];
}) {
  const intl = useIntl();
  return (
    <Box border="standard" borderRadius="panel" padding="2u">
      <Row spacing="2u" collapseBelow="small">
        <Column width="11rem">
          <CaptureFrame
            capture={finding.capture}
            region={finding.region}
            label={intl.formatMessage(messages.problemCapture, { market: market.name })}
          />
        </Column>
        <Column width="fluid">
          <Rows spacing="1.5u">
            <Rows spacing="0.5u">
              <Text size="xsmall" tone="subtle">
                <FormattedMessage {...messages.biggestProblem} />
              </Text>
              <Title tagName="h2" typographyRole="section-title" wrapStyle="pretty">
                {finding.headline}
              </Title>
              <Text size="small" tone="subtle" wrapStyle="pretty">
                {finding.reason}
              </Text>
            </Rows>
            <Row spacing="1u" wrap="wrap" constrainChildren={false}>
              <Button variant="outline" size="sm" onClick={onOpen}>
                <FormattedMessage {...messages.seeFix} />
              </Button>
              {onCreateIssue ? (
                <Button variant="outline" size="sm" onClick={() => onCreateIssue(finding.id)}>
                  <FormattedMessage {...messages.createIssue} />
                </Button>
              ) : null}
            </Row>
          </Rows>
        </Column>
      </Row>
    </Box>
  );
}

function ProblemRow({
  shown: { finding, market },
  onOpen,
}: {
  shown: UxAuditMarketFinding;
  onOpen: () => void;
}) {
  const intl = useIntl();
  const priority = priorityOf(finding);
  return (
    <ListItem>
      <Row spacing="1.5u" alignY="center">
        <PriorityIcon priority={priority} />
        <Column width="fluid" alignY="center">
          <Text size="small" weight="medium" wrapStyle="pretty">
            {finding.title}
          </Text>
          <Box hideAbove="small">
            <Text size="xsmall" tone="subtle">
              <FormattedMessage
                {...messages.marketAndPriority}
                values={{ market: market.name, priority: <PriorityName priority={priority} /> }}
              />
            </Text>
          </Box>
        </Column>
        <Box display="flex" spacing="1.5u" flexSize="fixed" hideBelow="small">
          <Column width="7rem">
            <Text size="small" tone="subtle">
              {market.name}
            </Text>
          </Column>
          <Column width="5rem">
            <Text size="small" tone="subtle">
              <PriorityName priority={priority} />
            </Text>
          </Column>
        </Box>
        <Button
          variant="outline"
          size="compact"
          aria-label={intl.formatMessage(messages.seeFixNamed, { problem: finding.title })}
          onClick={onOpen}
        >
          <FormattedMessage {...messages.seeFix} />
        </Button>
      </Row>
    </ListItem>
  );
}

/** The score of each market, the biggest problem, and the ones to fix after it. */
export function ReportOverview({
  audit,
  onOpenFinding,
  onShowProblems,
  onShowUnfinished,
  onCreateIssue,
  onAddNumbers,
  onAddCheckout,
  technicalChecks,
}: ReportExtras &
  Pick<ProblemActions, "onCreateIssue"> & {
    audit: UxAudit;
    onOpenFinding: (findingId: string) => void;
    onShowProblems: () => void;
    /** Opens why some markets have no score. */
    onShowUnfinished: () => void;
  }) {
  const ranked = rankFindings(audit.markets);
  const scored = scoredMarkets(audit.markets);
  const unscoredCount = audit.markets.length - scored.length;
  const biggest = ranked[0] ?? null;

  return (
    <Rows spacing="4u">
      {onAddNumbers ? (
        <Box background="info" borderRadius="panel" paddingX="2u" paddingY="1.5u">
          <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false}>
            <InfoIcon aria-hidden className="size-4 shrink-0 text-info" />
            <Column width="fluid" minWidth="14rem" alignY="center">
              <Text size="small" weight="medium">
                <FormattedMessage {...messages.addNumbersText} />
              </Text>
            </Column>
            <Button variant="floating" size="sm" onClick={onAddNumbers}>
              <FormattedMessage {...messages.addNumbers} />
            </Button>
          </Row>
        </Box>
      ) : null}

      <Grid
        columns={biggest ? { base: 1, large: ["fill", "27rem"] } : 1}
        spacing="4u"
        alignY="start"
      >
        <Rows spacing="0.5u">
          <Row spacing="1.5u" alignX="spaceBetween" alignY="baseline" wrap="wrap">
            <Title tagName="h2" typographyRole="card-title">
              <FormattedMessage {...messages.scoreByMarket} />
            </Title>
            <Text size="xsmall" tone="subtle">
              <FormattedMessage {...messages.scoreMeaning} />
            </Text>
          </Row>
          <List variant="divided">
            {scored.map(({ market, score }) => (
              <ScoreRow key={market.id} market={market} score={score} />
            ))}
            {unscoredCount > 0 ? (
              <ListItem>
                <NoteRow
                  title={
                    <FormattedMessage
                      {...messages.withoutScore}
                      values={{ count: unscoredCount }}
                    />
                  }
                  description={<FormattedMessage {...messages.withoutScoreText} />}
                  action={
                    <Button variant="outline" size="compact" onClick={onShowUnfinished}>
                      <FormattedMessage {...messages.seeWhy} />
                    </Button>
                  }
                />
              </ListItem>
            ) : null}
            {onAddCheckout ? (
              <ListItem>
                <NoteRow
                  title={<FormattedMessage {...messages.checkoutMissing} />}
                  description={<FormattedMessage {...messages.checkoutMissingText} />}
                  action={
                    <Button variant="outline" size="compact" onClick={onAddCheckout}>
                      <FormattedMessage {...messages.addCheckout} />
                    </Button>
                  }
                />
              </ListItem>
            ) : null}
          </List>
        </Rows>
        {biggest ? (
          <BiggestProblem
            shown={biggest}
            onOpen={() => onOpenFinding(biggest.finding.id)}
            onCreateIssue={onCreateIssue}
          />
        ) : null}
      </Grid>

      {ranked.length > 0 ? (
        <Rows spacing="0.5u">
          <Row spacing="1.5u" alignX="spaceBetween" alignY="center">
            <Title tagName="h2" typographyRole="card-title">
              <FormattedMessage {...messages.topProblems} />
            </Title>
            <Button variant="ghost" size="compact" onClick={onShowProblems}>
              <FormattedMessage {...messages.seeAllProblems} values={{ count: ranked.length }} />
            </Button>
          </Row>
          <List variant="divided">
            {ranked.slice(0, TOP_PROBLEM_COUNT).map((shown) => (
              <ProblemRow
                key={shown.finding.id}
                shown={shown}
                onOpen={() => onOpenFinding(shown.finding.id)}
              />
            ))}
          </List>
        </Rows>
      ) : (
        <Text size="small" tone="subtle">
          <FormattedMessage {...messages.nothingFound} />
        </Text>
      )}

      {technicalChecks ? (
        <Box border="standard" borderRadius="panel" padding="2u">
          <NoteRow
            title={<FormattedMessage {...messages.technicalChecks} />}
            description={
              <FormattedMessage
                {...(technicalChecks.biggest
                  ? messages.technicalCountsWithBiggest
                  : messages.technicalCounts)}
                values={{
                  passed: technicalChecks.passed,
                  toFix: technicalChecks.toFix,
                  biggest: technicalChecks.biggest,
                }}
              />
            }
            action={
              <Button variant="outline" size="compact" onClick={technicalChecks.onOpen}>
                <FormattedMessage {...messages.seeChecks} />
              </Button>
            }
          />
        </Box>
      ) : null}
    </Rows>
  );
}
