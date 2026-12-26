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
import { CheckCircleIcon, InfoIcon } from "@phosphor-icons/react";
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Text, Title } from "@/components/ui/typography";

import { CaptureFrame } from "../showing-markets/capture-frame";
import {
  isCheckoutPage,
  priorityOf,
  rankFindings,
  scoreLabel,
  scoredMarkets,
  type UxAudit,
  type UxAuditCheckoutOutcome,
  type UxAuditMarketFinding,
  type UxAuditScoredMarket,
  type UxAuditScoreChange,
  type UxAuditScoreLabel,
} from "../ux-audit";
import { uxAuditMessages as messages } from "../ux-audit.messages";
import { PriorityIcon, PriorityName } from "./priority";
import { IssueLinks, type ProblemActions } from "./problem-page";

/** Parts of the report that show once the app has them. */
export type ReportExtras = {
  /** Opens the visitor numbers, which say what a problem could be worth. */
  onAddNumbers?: () => void;
  technicalChecks?: { passed: number; toFix: number; biggest: string | null; onOpen: () => void };
};

const TOP_PROBLEM_COUNT = 5;

const SCORES: Record<UxAuditScoreLabel, { name: MessageDescriptor; tone: MeterTone }> = {
  poor: { name: messages.scorePoor, tone: "critical" },
  needs_work: { name: messages.scoreNeedsWork, tone: "warning" },
  good: { name: messages.scoreGood, tone: "positive" },
};

/** Why a checkout wasn't checked to the end. */
const CHECKOUT_STOPS: Record<
  Exclude<UxAuditCheckoutOutcome, "reached_payment">,
  MessageDescriptor
> = {
  not_found: messages.checkoutNotFound,
  needs_account: messages.checkoutNeedsAccount,
  stuck: messages.checkoutStuck,
  blocked: messages.checkoutBlocked,
  failed: messages.checkoutFailed,
};
const CHECKOUT_STOP_CODES = Object.keys(CHECKOUT_STOPS) as (keyof typeof CHECKOUT_STOPS)[];

const CHANGES: Record<UxAuditScoreChange["code"], MessageDescriptor> = {
  none: messages.changeNone,
  up: messages.changeUp,
  down: messages.changeDown,
  checked_more: messages.changeCheckedMore,
};

function ScoreChange({ change }: { change: UxAuditScoreChange }) {
  return (
    <Text size="xsmall" tone="subtle">
      <FormattedMessage
        {...CHANGES[change.code]}
        values={{ score: "from" in change ? change.from : null }}
      />
    </Text>
  );
}

function ScoreRow({
  market,
  score,
  change,
  showsChanges,
}: UxAuditScoredMarket & { showsChanges: boolean }) {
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
          <Text size="small" weight="medium" numeric="tabular" alignment="end">
            {score}
          </Text>
        </Column>
        <Column alignY="center" width="5rem">
          <Text size="xsmall" tone="subtle">
            <FormattedMessage {...name} />
          </Text>
          {change ? (
            <Box hideAbove="small">
              <ScoreChange change={change} />
            </Box>
          ) : null}
        </Column>
        {showsChanges ? (
          <Box display="flex" flexSize="fixed" hideBelow="small">
            <Column alignY="center" width="5.5rem">
              {change ? <ScoreChange change={change} /> : null}
            </Column>
          </Box>
        ) : null}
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
  action?: ReactNode;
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
              <Title tagName="h2" typographyRole="card-title" wrapStyle="pretty">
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
              {finding.issues.length ? (
                <IssueLinks issues={finding.issues} />
              ) : onCreateIssue ? (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => onCreateIssue(finding.problemId)}
                >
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

/** One problem on a line. `state` is its priority, or that it is fixed. */
function ProblemLine({
  icon,
  title,
  marketName,
  state,
  change,
  action,
}: {
  icon: ReactNode;
  title: string;
  marketName: string;
  state: ReactNode;
  /** How it differs from the audit before. */
  change?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <ListItem>
      <Row spacing="1.5u" alignY="center">
        {icon}
        <Column width="fluid" alignY="center">
          <Text size="small" weight="medium" wrapStyle="pretty">
            {title}
          </Text>
          <Box hideAbove="small">
            <Text size="xsmall" tone="subtle">
              <FormattedMessage
                {...messages.marketAndPriority}
                values={{ market: marketName, priority: state }}
              />
            </Text>
          </Box>
        </Column>
        <Box display="flex" spacing="1.5u" flexSize="fixed" hideBelow="small">
          <Column width="7rem">
            <Text size="small" tone="subtle">
              {marketName}
            </Text>
          </Column>
          <Column width="5rem">
            <Text size="small" tone="subtle">
              {state}
            </Text>
          </Column>
          {change === undefined ? null : (
            <Column width="8rem">
              <Text size="small" tone="subtle">
                {change}
              </Text>
            </Column>
          )}
        </Box>
        {/* Lines without a button keep their columns in place. */}
        <Column width="content" minWidth="3.75rem">
          {action}
        </Column>
      </Row>
    </ListItem>
  );
}

function ProblemRow({
  shown: { finding, market },
  showsChange = false,
  onOpen,
}: {
  shown: UxAuditMarketFinding;
  showsChange?: boolean;
  onOpen: () => void;
}) {
  const intl = useIntl();
  const priority = priorityOf(finding);
  const change = isCheckoutPage(finding.page) ? messages.changeNewInCheckout : messages.changeNew;
  return (
    <ProblemLine
      icon={<PriorityIcon priority={priority} />}
      title={finding.title}
      marketName={market.name}
      state={<PriorityName priority={priority} />}
      change={showsChange ? <FormattedMessage {...change} /> : undefined}
      action={
        <Button
          variant="outline"
          size="compact"
          aria-label={intl.formatMessage(messages.seeFixNamed, { problem: finding.title })}
          onClick={onOpen}
        >
          <FormattedMessage {...messages.seeFix} />
        </Button>
      }
    />
  );
}

/** What is fixed or new since the audit before, and every problem in the second tab. */
function LatestChanges({
  audit,
  ranked,
  onOpenFinding,
  children,
}: {
  audit: UxAudit;
  ranked: readonly UxAuditMarketFinding[];
  onOpenFinding: (findingId: string) => void;
  /** The list of all problems. */
  children: ReactNode;
}) {
  const intl = useIntl();
  const fixed = audit.markets.flatMap(({ market, fixed: solved }) =>
    solved.map((problem) => ({ ...problem, market })),
  );
  const added = ranked.filter(({ finding }) => finding.isNew);
  return (
    <Tabs defaultValue="new" spacing="0.5u">
      <Box border="bottom" paddingBottom="0.5u">
        <TabsList variant="line" aria-label={intl.formatMessage(messages.problemLists)}>
          <TabsTrigger value="new">
            <FormattedMessage {...messages.whatsNew} />
          </TabsTrigger>
          <TabsTrigger value="all">
            <FormattedMessage {...messages.allProblems} />
          </TabsTrigger>
        </TabsList>
      </Box>
      <TabsContent value="new">
        {fixed.length + added.length > 0 ? (
          <List variant="divided">
            {fixed.map(({ problemId, title, market }) => (
              <ProblemLine
                key={problemId}
                icon={
                  <CheckCircleIcon
                    aria-hidden
                    weight="fill"
                    className="size-4.5 shrink-0 text-success"
                  />
                }
                title={title}
                marketName={market.name}
                state={<FormattedMessage {...messages.changeFixed} />}
                change={null}
              />
            ))}
            {added.map((shown) => (
              <ProblemRow
                key={shown.finding.id}
                shown={shown}
                showsChange
                onOpen={() => onOpenFinding(shown.finding.id)}
              />
            ))}
          </List>
        ) : (
          <Box paddingY="1.5u">
            <Text size="small" tone="subtle">
              <FormattedMessage {...messages.nothingNew} />
            </Text>
          </Box>
        )}
      </TabsContent>
      <TabsContent value="all">{children}</TabsContent>
    </Tabs>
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
    /** Adds the checkout to the next audit. Left out when the site can't have it, or has it. */
    onAddCheckout?: () => void;
    /** Opens why some markets have no score. */
    onShowUnfinished: () => void;
  }) {
  const intl = useIntl();
  const ranked = rankFindings(audit.markets);
  const scored = scoredMarkets(audit.markets);
  const unscoredCount = audit.markets.length - scored.length;
  const biggest = ranked[0] ?? null;
  const comparesWithBefore = audit.markets.some(({ previous }) => previous !== null);
  const checkoutLowered = scored.some(({ change }) => change?.code === "checked_more");
  const topProblems = (
    <List variant="divided">
      {ranked.slice(0, TOP_PROBLEM_COUNT).map((shown) => (
        <ProblemRow
          key={shown.finding.id}
          shown={shown}
          onOpen={() => onOpenFinding(shown.finding.id)}
        />
      ))}
    </List>
  );
  const seeAll = (
    <Button variant="ghost" size="compact" onClick={onShowProblems}>
      <FormattedMessage {...messages.seeAllProblems} values={{ count: ranked.length }} />
    </Button>
  );
  const nothingFound = (
    <Text size="small" tone="subtle">
      <FormattedMessage {...messages.nothingFound} />
    </Text>
  );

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

      {checkoutLowered ? (
        <Box background="info" borderRadius="panel" paddingX="2u" paddingY="1.5u">
          <Row spacing="1u" alignY="start">
            <InfoIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-info" />
            <Column width="fluid">
              <Text size="small" weight="medium" wrapStyle="pretty">
                <FormattedMessage {...messages.checkoutIsNew} />
              </Text>
            </Column>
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
            {scored.map((row) => (
              <ScoreRow key={row.market.id} {...row} showsChanges={comparesWithBefore} />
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
            {CHECKOUT_STOP_CODES.map((code) => {
              const names = audit.markets
                .filter(({ status, checkout }) => status.code === "checked" && checkout === code)
                .map(({ market }) => market.name);
              return names.length ? (
                <ListItem key={code}>
                  <NoteRow
                    title={
                      <FormattedMessage
                        {...messages.checkoutUnfinished}
                        values={{ markets: intl.formatList(names) }}
                      />
                    }
                    description={<FormattedMessage {...CHECKOUT_STOPS[code]} />}
                  />
                </ListItem>
              ) : null;
            })}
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

      {comparesWithBefore ? (
        <LatestChanges audit={audit} ranked={ranked} onOpenFinding={onOpenFinding}>
          {ranked.length > 0 ? (
            <Rows spacing="0.5u">
              {topProblems}
              {ranked.length > TOP_PROBLEM_COUNT ? <Row spacing="0">{seeAll}</Row> : null}
            </Rows>
          ) : (
            <Box paddingY="1.5u">{nothingFound}</Box>
          )}
        </LatestChanges>
      ) : ranked.length > 0 ? (
        <Rows spacing="0.5u">
          <Row spacing="1.5u" alignX="spaceBetween" alignY="center">
            <Title tagName="h2" typographyRole="card-title">
              <FormattedMessage {...messages.topProblems} />
            </Title>
            {seeAll}
          </Row>
          {topProblems}
        </Rows>
      ) : (
        nothingFound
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
