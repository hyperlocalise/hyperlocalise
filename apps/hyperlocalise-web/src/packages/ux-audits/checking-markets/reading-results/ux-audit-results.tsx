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
import { ArrowRightIcon } from "@phosphor-icons/react";
import type { ReactNode } from "react";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Box } from "@/components/ui/layout/box";
import { Grid } from "@/components/ui/layout/grid";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { List, ListItem } from "@/components/ui/list";
import { MiddleCutText } from "@/components/ui/middle-cut-text";
import { Section } from "@/components/ui/section";
import { StatusBadge, type StatusKind } from "@/components/ui/status-badge";
import { Text } from "@/components/ui/typography";

import { CaptureFrame } from "../showing-markets/capture-frame";
import { MARKET_COLUMNS } from "../showing-markets/market-columns";
import { MarketName } from "../showing-markets/market-name";
import { pagePath } from "../site-url";
import {
  rankFindings,
  summarizeMarkets,
  type UxAudit,
  type UxAuditMarketFinding,
  type UxAuditMarketLabel,
  type UxAuditMarketStatus,
  type UxAuditMarketSummary,
  type UxAuditProblem,
  type UxAuditStop,
} from "../ux-audit";
import { uxAuditMessages as messages } from "../ux-audit.messages";

const LABELS = {
  fix_first: { kind: "failed", label: messages.labelFixFirst },
  needs_work: { kind: "problem", label: messages.labelNeedsWork },
  works_well: { kind: "done", label: messages.labelWorksWell },
  not_finished: { kind: "stopped", label: messages.marketNotFinished },
} as const satisfies Record<UxAuditMarketLabel, { kind: StatusKind; label: MessageDescriptor }>;

const PROBLEMS: Record<UxAuditProblem, MessageDescriptor> = {
  blocked: messages.reasonBlocked,
  timed_out: messages.reasonTimedOut,
  failed: messages.reasonFailed,
  country_unavailable: messages.reasonCountryUnavailable,
  cancelled: messages.reasonCancelled,
};

const STOPS: Record<UxAuditStop, MessageDescriptor> = {
  sign_in: messages.stoppedAtSignIn,
  code: messages.stoppedAtCode,
  payment: messages.stoppedAtPayment,
};

/** Why a market has no complete result, or how far a visit got. Null when there is nothing to say. */
function statusNote(status: UxAuditMarketStatus) {
  if (status.code === "not_finished") return PROBLEMS[status.reason];
  if (status.code === "checked" && status.stoppedAt) return STOPS[status.stoppedAt];
  return null;
}

function MarketResult({
  summary: { run, label, biggest, otherCount },
  onOpenFinding,
}: {
  summary: UxAuditMarketSummary;
  onOpenFinding: (finding: UxAuditMarketFinding) => void;
}) {
  const intl = useIntl();
  const { market, status, latestCapture } = run;
  const note = statusNote(status);

  return (
    <Card size="sm" height="fill">
      <CardContent spacing="1.5u">
        <Row spacing="1u" alignX="spaceBetween" alignY="center">
          <MarketName market={market} />
          <StatusBadge status={LABELS[label].kind}>
            <FormattedMessage {...LABELS[label].label} />
          </StatusBadge>
        </Row>
        <CaptureFrame
          capture={biggest?.capture ?? latestCapture}
          region={biggest?.capture ? biggest.region : null}
          label={intl.formatMessage(biggest ? messages.problemCapture : messages.latestCapture, {
            market: market.name,
          })}
        />
        <Rows spacing="0.25u">
          {biggest ? (
            <Text size="small" weight="medium" wrapStyle="pretty">
              {biggest.title}
            </Text>
          ) : status.code === "checked" ? (
            <Text size="small" weight="medium">
              <FormattedMessage {...messages.nothingFound} />
            </Text>
          ) : null}
          {otherCount > 0 ? (
            <Text size="xsmall" tone="subtle">
              <FormattedMessage {...messages.otherProblems} values={{ count: otherCount }} />
            </Text>
          ) : null}
          {note ? (
            <Text size="small" tone="subtle" wrapStyle="pretty">
              <FormattedMessage {...note} />
            </Text>
          ) : null}
        </Rows>
        {biggest ? (
          <Button
            variant="ghost"
            size="sm"
            width="content"
            flushStart
            aria-label={intl.formatMessage(messages.openProblemNamed, { problem: biggest.title })}
            onClick={() => onOpenFinding({ finding: biggest, market })}
          >
            <FormattedMessage {...messages.openProblem} />
          </Button>
        ) : null}
      </CardContent>
    </Card>
  );
}

/** What was found in each market, starting with the one problem to fix first. */
export function UxAuditResults({
  audit,
  onOpenFinding,
  onShowFindings,
  onVerifySite,
  startAgain,
}: {
  audit: UxAudit;
  onOpenFinding: (finding: UxAuditMarketFinding) => void;
  /** Opens every problem that was found. */
  onShowFindings: () => void;
  /** Opens the steps to verify the site. Left out for people who may not do it. */
  onVerifySite?: () => void;
  /** The button that starts another audit. Left out for people who may not run one. */
  startAgain?: ReactNode;
}) {
  const ranked = rankFindings(audit.markets);
  const fixFirst = ranked[0] ?? null;
  const summaries = summarizeMarkets(audit.markets);
  const checkedCount = audit.markets.filter(({ status }) => status.code === "checked").length;
  const pageUrls = [...new Set(audit.markets.flatMap((run) => run.pageUrls))];

  return (
    <Rows spacing="4u">
      <Section
        title={
          fixFirst ? (
            <FormattedMessage
              {...messages.fixFirstTitle}
              values={{ market: fixFirst.market.name, problem: fixFirst.finding.title }}
            />
          ) : checkedCount > 0 ? (
            <FormattedMessage {...messages.nothingFoundTitle} values={{ site: audit.site }} />
          ) : (
            <FormattedMessage {...messages.notCheckedTitle} values={{ site: audit.site }} />
          )
        }
        description={
          fixFirst ? (
            fixFirst.finding.summary
          ) : checkedCount > 0 ? (
            <FormattedMessage {...messages.nothingFoundDescription} />
          ) : (
            <FormattedMessage {...messages.notCheckedDescription} />
          )
        }
        actions={
          <>
            {startAgain}
            {fixFirst ? (
              <Button onClick={() => onOpenFinding(fixFirst)}>
                <FormattedMessage {...messages.openFixFirst} />
                <ArrowRightIcon data-icon="inline-end" className="rtl:rotate-180" />
              </Button>
            ) : null}
          </>
        }
      >
        <Rows spacing="2u">
          <Grid columns={MARKET_COLUMNS} spacing="2u">
            {summaries.map((summary) => (
              <MarketResult
                key={summary.run.market.id}
                summary={summary}
                onOpenFinding={onOpenFinding}
              />
            ))}
          </Grid>
          {ranked.length > 0 ? (
            <Box>
              <Button variant="outline" onClick={onShowFindings}>
                <FormattedMessage {...messages.showAllProblems} values={{ count: ranked.length }} />
              </Button>
            </Box>
          ) : null}
        </Rows>
      </Section>

      {pageUrls.length > 0 ? (
        <Section
          title={<FormattedMessage {...messages.checkedPagesTitle} />}
          description={
            <FormattedMessage {...messages.checkedPagesDescription} values={{ site: audit.site }} />
          }
        >
          <List variant="divided" density="compact" maxHeight="medium">
            {pageUrls.map((url) => (
              <ListItem key={url}>
                <Text tagName="div" size="small">
                  <MiddleCutText>{pagePath(url)}</MiddleCutText>
                </Text>
              </ListItem>
            ))}
          </List>
        </Section>
      ) : null}

      {audit.siteIsVerified ? null : (
        <Alert announce="static" intent="neutral">
          <AlertDescription layout="row">
            <Text tagName="span" size="small" tone="content">
              <FormattedMessage {...messages.verifyNote} />
            </Text>
            {onVerifySite ? (
              <Button variant="outline" size="sm" onClick={onVerifySite}>
                <FormattedMessage {...messages.verifySite} />
              </Button>
            ) : null}
          </AlertDescription>
        </Alert>
      )}
    </Rows>
  );
}
