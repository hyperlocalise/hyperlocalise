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
import { FormattedMessage, useIntl } from "react-intl";

import { Card, CardContent } from "@/components/ui/card";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { Grid } from "@/components/ui/layout/grid";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { MiddleCutText } from "@/components/ui/middle-cut-text";
import { OperationProgress } from "@/components/ui/operation-progress";
import { Section } from "@/components/ui/section";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusBadge, type StatusKind } from "@/components/ui/status-badge";
import { Text } from "@/components/ui/typography";
import { useAction } from "@/hooks/use-action";

import { CaptureFrame } from "../showing-markets/capture-frame";
import { MARKET_COLUMNS } from "../showing-markets/market-columns";
import { MarketName } from "../showing-markets/market-name";
import { pagePath } from "../site-url";
import type { UxAudit, UxAuditMarketRun, UxAuditMarketStatus } from "../ux-audit";
import { uxAuditMessages as messages } from "../ux-audit.messages";

const STATUSES = {
  queued: { kind: "queued", label: messages.marketQueued },
  checking: { kind: "running", label: messages.marketChecking },
  checked: { kind: "done", label: messages.marketChecked },
  not_finished: { kind: "stopped", label: messages.marketNotFinished },
} as const satisfies Record<UxAuditMarketStatus["code"], { kind: StatusKind; label: object }>;

function MarketProgress({ run }: { run: UxAuditMarketRun }) {
  const intl = useIntl();
  const { market, status, latestCapture, currentUrl } = run;
  const { kind, label } = STATUSES[status.code];
  const waitsForCapture =
    !latestCapture && (status.code === "queued" || status.code === "checking");

  return (
    <Card size="sm" height="fill">
      <CardContent spacing="1.5u">
        <Row spacing="1u" alignX="spaceBetween" alignY="center">
          <MarketName market={market} />
          <StatusBadge status={kind}>
            <FormattedMessage {...label} />
          </StatusBadge>
        </Row>
        {waitsForCapture ? (
          <Skeleton aspectRatio="4/5" />
        ) : (
          <CaptureFrame
            capture={latestCapture}
            label={intl.formatMessage(messages.latestCapture, { market: market.name })}
          />
        )}
        {/* Keeps its line while there is no page yet, so the cards don't jump. */}
        <Text tagName="div" size="xsmall" tone="subtle">
          {currentUrl ? (
            <MiddleCutText>{pagePath(currentUrl)}</MiddleCutText>
          ) : (
            <FormattedMessage {...messages.noPageYet} />
          )}
        </Text>
      </CardContent>
    </Card>
  );
}

/** Each market while it is checked, with the last thing a visitor there would see. */
export function UxAuditProgress({
  audit,
  onCancel,
}: {
  audit: UxAudit;
  /** Left out for people who may not cancel it. */
  onCancel?: () => Promise<unknown>;
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const cancel = useAction({
    onStart: failure.clear,
    run: async () => onCancel?.(),
    onFail: (_input, error) => failure.show(intl.formatMessage(messages.cancelFailed), error),
  });
  const completed = audit.markets.filter(
    ({ status }) => status.code === "checked" || status.code === "not_finished",
  ).length;

  return (
    <Section
      title={<FormattedMessage {...messages.progressTitle} values={{ site: audit.site }} />}
      description={<FormattedMessage {...messages.progressDescription} />}
    >
      <Rows spacing="3u">
        <OperationProgress
          label={<FormattedMessage {...messages.checkingMarkets} />}
          completed={completed}
          total={audit.markets.length}
          onStop={onCancel ? () => cancel.start(undefined) : undefined}
          isStopping={cancel.isPending}
        />
        {failure.notice}
        <Grid columns={MARKET_COLUMNS} spacing="2u">
          {audit.markets.map((run) => (
            <MarketProgress key={run.market.id} run={run} />
          ))}
        </Grid>
      </Rows>
    </Section>
  );
}
