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
import { WarningIcon } from "@phosphor-icons/react";
import type { ReactNode } from "react";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { Button } from "@/components/ui/button";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { Box } from "@/components/ui/layout/box";
import { Column } from "@/components/ui/layout/column";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { List, ListItem } from "@/components/ui/list";
import { PageHeader } from "@/components/ui/page-header";
import { Spinner } from "@/components/ui/spinner";
import { StatusMark } from "@/components/ui/status-badge";
import { Text } from "@/components/ui/typography";
import { useAction } from "@/hooks/use-action";

import { CHECKING, OPENING, PAGE_NAMES } from "../showing-markets/page-names";
import {
  openFindings,
  type UxAudit,
  type UxAuditMarketRun,
  type UxAuditPage,
  type UxAuditProblem,
} from "../ux-audit";
import { uxAuditMessages as messages } from "../ux-audit.messages";

export type UxAuditProgressProps = {
  audit: UxAudit;
  /** Left out for people who may not stop it. */
  onCancel?: () => Promise<unknown>;
  onShowReport: () => void;
  /** Opens the start of a new audit, for when no market could be checked. */
  onRunAudit?: () => void;
  /** Opens how a team lets our visits in. */
  onShowHowToAllow?: () => void;
  onRetryMarket?: (auditId: string, marketId: string) => Promise<unknown>;
};

const PROBLEMS: Record<UxAuditProblem, { title: MessageDescriptor; text: MessageDescriptor }> = {
  blocked: { title: messages.blockedTitle, text: messages.blockedText },
  timed_out: { title: messages.timedOutTitle, text: messages.timedOutText },
  failed: { title: messages.failedTitle, text: messages.failedText },
  country_unavailable: {
    title: messages.countryUnavailableTitle,
    text: messages.countryUnavailableText,
  },
  cancelled: { title: messages.cancelledTitle, text: messages.cancelledText },
};

const CAN_TRY_AGAIN: readonly UxAuditProblem[] = ["timed_out", "failed", "country_unavailable"];

function MarketRow({
  icon,
  name,
  end,
  children,
}: {
  icon: ReactNode;
  name: string;
  end?: ReactNode;
  children: ReactNode;
}) {
  return (
    <ListItem>
      <Row spacing="1.5u" alignY="start">
        <Box display="flex" alignY="center" flexSize="fixed" paddingTop="0.25u">
          {icon}
        </Box>
        <Box display="flex" flexWrap="wrap" spacing="0.5u" flexSize="fill">
          <Column width="9rem">
            <Text size="small" weight="medium">
              {name}
            </Text>
          </Column>
          <Column width="fluid" minWidth="12rem">
            {children}
          </Column>
        </Box>
        {end ? <Box flexSize="fixed">{end}</Box> : null}
      </Row>
    </ListItem>
  );
}

function CheckedOrWaitingMarket({ run }: { run: UxAuditMarketRun }) {
  const { market, status } = run;
  if (status.code === "checking") {
    return (
      <MarketRow
        icon={
          <Box display="flex" textTone="info">
            <Spinner />
          </Box>
        }
        name={market.name}
      >
        <Text size="small">
          <FormattedMessage {...(status.page ? CHECKING[status.page] : OPENING)[status.device]} />
        </Text>
      </MarketRow>
    );
  }
  if (status.code !== "checked") {
    return (
      <MarketRow icon={<StatusMark status="queued" />} name={market.name}>
        <Text size="small" tone="subtle">
          <FormattedMessage {...messages.marketWaiting} />
        </Text>
      </MarketRow>
    );
  }
  return (
    <MarketRow
      icon={<StatusMark status="done" />}
      name={market.name}
      end={
        <Text size="small" tone="subtle">
          <FormattedMessage
            {...messages.problemCount}
            values={{ count: openFindings(run).length }}
          />
        </Text>
      }
    >
      <Text size="small" tone="subtle">
        <FormattedMessage {...messages.marketDone} />
      </Text>
    </MarketRow>
  );
}

function UnfinishedMarket({
  market,
  reason,
  page,
  onShowHowToAllow,
  onTryAgain,
}: {
  market: UxAuditMarketRun["market"];
  reason: UxAuditProblem;
  page: UxAuditPage | null;
  onShowHowToAllow?: () => void;
  onTryAgain?: () => Promise<unknown>;
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const tryAgain = useAction({
    onStart: failure.clear,
    run: async () => onTryAgain?.(),
    onFail: (_input, error) => failure.show(intl.formatMessage(messages.startFailed), error),
  });
  const { title, text } = PROBLEMS[reason];
  return (
    <MarketRow
      icon={
        <WarningIcon
          weight="fill"
          role="img"
          aria-label={intl.formatMessage(messages.marketNotFinished)}
          className="size-4 text-warning"
        />
      }
      name={market.name}
      end={
        reason === "blocked" && onShowHowToAllow ? (
          <Button variant="outline" size="compact" onClick={onShowHowToAllow}>
            <FormattedMessage {...messages.showHowToAllow} />
          </Button>
        ) : onTryAgain && CAN_TRY_AGAIN.includes(reason) ? (
          <Button
            variant="outline"
            size="compact"
            pending={tryAgain.isPending}
            onClick={() => tryAgain.start(undefined)}
          >
            <FormattedMessage {...messages.tryAgain} />
          </Button>
        ) : null
      }
    >
      <Rows spacing="0.25u">
        <Text size="small" weight="medium">
          <FormattedMessage {...title} />
        </Text>
        <Text size="small" tone="subtle" wrapStyle="pretty">
          {reason === "blocked" && page ? (
            <FormattedMessage
              {...messages.blockedTextWithPage}
              values={{ page: <FormattedMessage {...PAGE_NAMES[page]} /> }}
            />
          ) : (
            <FormattedMessage {...text} />
          )}
        </Text>
        {failure.notice}
      </Rows>
    </MarketRow>
  );
}

/** Each market of an audit on one line: while it runs, and when some could not be checked. */
export function UxAuditProgress({
  audit,
  onCancel,
  onShowReport,
  onRunAudit,
  onShowHowToAllow,
  onRetryMarket,
}: UxAuditProgressProps) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const cancel = useAction({
    onStart: failure.clear,
    run: async () => onCancel?.(),
    onFail: (_input, error) => failure.show(intl.formatMessage(messages.stopFailed), error),
  });
  const runs = audit.status === "running";
  const checkedCount = audit.markets.filter(({ status }) => status.code === "checked").length;
  const hasReport = audit.markets.some(
    ({ status, findings }) => status.code === "checked" || findings.length > 0,
  );
  // What needs a person comes first. While the audit runs, nothing moves.
  const markets = runs
    ? audit.markets
    : audit.markets.toSorted(
        (a, b) => Number(a.status.code === "checked") - Number(b.status.code === "checked"),
      );

  return (
    <Box maxWidth="detail" width="full" centered>
      <Rows spacing="3u">
        <PageHeader
          titleVisibility="visible"
          title={audit.site}
          description={
            runs ? (
              <FormattedMessage {...messages.runningDescription} />
            ) : (
              <FormattedMessage
                {...messages.partlyFinishedDescription}
                values={{
                  count: checkedCount,
                  total: intl.formatMessage(messages.marketCount, { count: audit.markets.length }),
                }}
              />
            )
          }
          actions={
            runs ? (
              onCancel ? (
                <Button
                  variant="outline"
                  size="sm"
                  pending={cancel.isPending}
                  onClick={() => cancel.start(undefined)}
                >
                  <FormattedMessage {...messages.stop} />
                </Button>
              ) : null
            ) : hasReport ? (
              <Button variant="outline" size="sm" onClick={onShowReport}>
                <FormattedMessage {...messages.showReport} />
              </Button>
            ) : onRunAudit ? (
              <Button variant="outline" size="sm" onClick={onRunAudit}>
                <FormattedMessage {...messages.runAudit} />
              </Button>
            ) : null
          }
        />
        {failure.notice}
        <List variant="divided">
          {markets.map((run) =>
            run.status.code === "not_finished" ? (
              <UnfinishedMarket
                key={run.market.id}
                market={run.market}
                reason={run.status.reason}
                page={run.status.page}
                onShowHowToAllow={onShowHowToAllow}
                onTryAgain={
                  onRetryMarket ? () => onRetryMarket(audit.id, run.market.id) : undefined
                }
              />
            ) : (
              <CheckedOrWaitingMarket key={run.market.id} run={run} />
            ),
          )}
        </List>
      </Rows>
    </Box>
  );
}
