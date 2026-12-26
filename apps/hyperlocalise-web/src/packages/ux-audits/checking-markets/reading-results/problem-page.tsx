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
import { ArrowSquareOutIcon } from "@phosphor-icons/react";
import { type ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { IssueTrackerIcon } from "@/components/issue-tracker/issue-tracker-icon";
import { Button } from "@/components/ui/button";
import { DescriptionItem, DescriptionList } from "@/components/ui/description-list";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { Box } from "@/components/ui/layout/box";
import { Grid } from "@/components/ui/layout/grid";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { PageHeader } from "@/components/ui/page-header";
import { Text, Title } from "@/components/ui/typography";
import { useAction } from "@/hooks/use-action";
import { formatLocaleDisplayName } from "@/lib/i18n/locale-display-names.messages";
import { formatTimestamp } from "@/lib/time-zone/format-timestamp";

import { CaptureFrame } from "../showing-markets/capture-frame";
import { PAGE_NAMES } from "../showing-markets/page-names";
import {
  confidenceOf,
  effortOf,
  priorityOf,
  type UxAuditCapture,
  type UxAuditIssue,
  type UxAuditMarketFinding,
  type UxAuditRegion,
} from "../ux-audit";
import { uxAuditMessages as messages } from "../ux-audit.messages";
import { PriorityIcon, PriorityName } from "./priority";
import { LEVELS } from "./report-problems";

/** What people can do with a problem. Each one is left out while the app can't do it. */
export type ProblemActions = {
  onCreateIssue?: (problemId: string) => void;
  onDismiss?: (problemId: string) => Promise<unknown>;
  /** Puts a dismissed problem back. */
  onRestore?: (problemId: string) => Promise<unknown>;
  onCheckAgain?: (findingId: string) => Promise<unknown>;
};

/** The issues that a problem was sent to. */
export function IssueLinks({ issues }: { issues: readonly UxAuditIssue[] }) {
  return issues.map(({ tracker, identifier, url }) => (
    <Button
      key={tracker}
      variant="outline"
      size="sm"
      render={<a href={url} target="_blank" rel="noreferrer" />}
    >
      <IssueTrackerIcon tracker={tracker} />
      {identifier}
      <ArrowSquareOutIcon aria-hidden data-icon="inline-end" />
    </Button>
  ));
}

function Part({ title, children }: { title: ReactNode; children: ReactNode }) {
  return (
    <Rows spacing="1u">
      <Title tagName="h2" typographyRole="card-title">
        {title}
      </Title>
      {children}
    </Rows>
  );
}

function CaptureTile({
  title,
  note,
  capture,
  region,
  label,
}: {
  title: ReactNode;
  note: string | null;
  capture: UxAuditCapture | null;
  region?: UxAuditRegion | null;
  label: string;
}) {
  return (
    <Rows spacing="1.5u">
      <Box background="faint" borderRadius="panel" padding="2u">
        <CaptureFrame capture={capture} region={region} label={label} />
      </Box>
      <Rows spacing="0">
        <Text size="small" weight="semibold">
          {title}
        </Text>
        {note ? (
          <Text size="small" tone="subtle">
            {note}
          </Text>
        ) : null}
      </Rows>
    </Rows>
  );
}

/** One problem: where it is on the page, why it matters, and how to fix it. */
export function ProblemPage({
  shown: { finding, market },
  auditedAt,
  onBack,
  onCreateIssue,
  onDismiss,
  onRestore,
  onCheckAgain,
}: ProblemActions & {
  shown: UxAuditMarketFinding;
  /** When the audit finished, or null while that is unknown. */
  auditedAt: string | null;
  onBack: () => void;
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const act = useAction({
    onStart: failure.clear,
    run: async (action: "dismiss" | "restore" | "checkAgain") => {
      if (action === "checkAgain") return onCheckAgain?.(finding.id);
      return action === "dismiss" ? onDismiss?.(finding.problemId) : onRestore?.(finding.problemId);
    },
    onFail: (_action, error) => failure.show(intl.formatMessage(messages.actionFailed), error),
  });
  const { visit, comparison } = finding;
  const priority = priorityOf(finding);
  const showsNew = finding.isNew && auditedAt !== null;
  const summary = finding.dismissed
    ? messages.problemSummaryDismissed
    : showsNew
      ? messages.problemSummaryNew
      : messages.problemSummary;

  return (
    <Box maxWidth="report" width="full" centered>
      <Rows spacing="3u">
        <PageHeader
          titleVisibility="visible"
          title={finding.title}
          back={{
            label: <FormattedMessage {...messages.tabProblems} />,
            link: <button type="button" onClick={onBack} />,
          }}
          meta={
            <Row spacing="1u" alignY="center">
              {finding.dismissed ? null : <PriorityIcon priority={priority} />}
              <Text size="small" tone="subtle">
                <FormattedMessage
                  {...summary}
                  values={{
                    priority: <PriorityName priority={priority} />,
                    market: market.name,
                    date: auditedAt
                      ? intl.formatDate(auditedAt, { month: "long", day: "numeric" })
                      : "",
                    page: <FormattedMessage {...PAGE_NAMES[finding.page]} />,
                  }}
                />
              </Text>
            </Row>
          }
          actions={
            <>
              {onDismiss && !finding.dismissed ? (
                <Button
                  variant="outline"
                  size="sm"
                  disabled={act.isPending}
                  onClick={() => act.start("dismiss")}
                >
                  <FormattedMessage {...messages.dismiss} />
                </Button>
              ) : null}
              {onRestore && finding.dismissed ? (
                <Button
                  variant="outline"
                  size="sm"
                  disabled={act.isPending}
                  onClick={() => act.start("restore")}
                >
                  <FormattedMessage {...messages.restore} />
                </Button>
              ) : null}
              {onCheckAgain ? (
                <Button
                  variant="outline"
                  size="sm"
                  disabled={act.isPending}
                  onClick={() => act.start("checkAgain")}
                >
                  <FormattedMessage {...messages.checkAgain} />
                </Button>
              ) : null}
              {finding.issues.length ? (
                <IssueLinks issues={finding.issues} />
              ) : onCreateIssue && !finding.dismissed ? (
                <Button size="sm" onClick={() => onCreateIssue(finding.problemId)}>
                  <FormattedMessage {...messages.createIssue} />
                </Button>
              ) : null}
            </>
          }
        />
        {failure.notice}
        {finding.dismissed ? (
          <Text size="small" tone="subtle">
            <FormattedMessage {...messages.dismissedText} />
          </Text>
        ) : null}

        <Grid
          columns={{ base: 1, large: comparison ? ["36rem", "fill"] : ["17.5rem", "fill"] }}
          spacing="4u"
          alignY="start"
        >
          <Grid columns={comparison ? { base: 1, small: 2 } : 1} spacing="2u">
            <CaptureTile
              title={market.name}
              note={finding.captureNote}
              capture={finding.capture}
              region={finding.region}
              label={intl.formatMessage(messages.problemCapture, { market: market.name })}
            />
            {comparison ? (
              <CaptureTile
                title={
                  <FormattedMessage
                    {...messages.whereItWorks}
                    values={{ market: comparison.marketName }}
                  />
                }
                note={comparison.note}
                capture={comparison.capture}
                label={intl.formatMessage(messages.siteCapture, { market: comparison.marketName })}
              />
            ) : null}
          </Grid>

          <Rows spacing="3u">
            <Part title={<FormattedMessage {...messages.whyItMatters} />}>
              <Text size="small" tone="subtle" lineHeight="loose" wrapStyle="pretty">
                {finding.reason}
              </Text>
            </Part>
            {finding.advice ? (
              <Part title={<FormattedMessage {...messages.howToFix} />}>
                <Text size="small" tone="subtle" lineHeight="loose" wrapStyle="pretty">
                  {finding.advice}
                </Text>
              </Part>
            ) : null}
            <Part title={<FormattedMessage {...messages.howWeChecked} />}>
              <DescriptionList divided labelWidth="narrow">
                {visit ? (
                  <DescriptionItem label={<FormattedMessage {...messages.visitedFrom} />}>
                    <FormattedMessage
                      {...messages.placeAndLanguage}
                      values={{
                        place: visit.city ?? market.name,
                        language: formatLocaleDisplayName(
                          intl,
                          new Intl.Locale(visit.language).language,
                        ),
                      }}
                    />
                  </DescriptionItem>
                ) : null}
                {visit?.deviceName ? (
                  <DescriptionItem label={<FormattedMessage {...messages.device} />}>
                    {visit.deviceName}
                  </DescriptionItem>
                ) : null}
                {visit ? (
                  <DescriptionItem label={<FormattedMessage {...messages.when} />}>
                    {formatTimestamp(visit.at, intl)}
                  </DescriptionItem>
                ) : null}
                <DescriptionItem label={<FormattedMessage {...messages.howSure} />}>
                  <FormattedMessage {...LEVELS[confidenceOf(finding)]} />
                </DescriptionItem>
                <DescriptionItem label={<FormattedMessage {...messages.columnEffort} />}>
                  <FormattedMessage {...LEVELS[effortOf(finding)]} />
                </DescriptionItem>
              </DescriptionList>
            </Part>
          </Rows>
        </Grid>

        <Box border="top" paddingTop="3u">
          <Rows spacing="1.5u">
            <Title tagName="h2" typographyRole="card-title">
              <FormattedMessage {...messages.technicalDetails} />
            </Title>
            <Grid columns={{ base: 1, large: 2 }} spacingX="5u" spacingY="1u" alignY="start">
              <DescriptionList divided labelWidth="wide">
                <DescriptionItem mono label={<FormattedMessage {...messages.pageAddress} />}>
                  <a
                    href={finding.pageUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="underline-offset-4 hover:underline"
                  >
                    {finding.pageUrl}
                  </a>
                </DescriptionItem>
                {visit?.element ? (
                  <DescriptionItem mono label={<FormattedMessage {...messages.element} />}>
                    {visit.element}
                  </DescriptionItem>
                ) : null}
                {visit?.found ? (
                  <DescriptionItem label={<FormattedMessage {...messages.found} />}>
                    {visit.found}
                  </DescriptionItem>
                ) : null}
                {visit?.expected ? (
                  <DescriptionItem
                    label={
                      <FormattedMessage {...messages.expectedIn} values={{ market: market.name }} />
                    }
                  >
                    {visit.expected}
                  </DescriptionItem>
                ) : null}
              </DescriptionList>
              {visit ? (
                <DescriptionList divided labelWidth="wide">
                  {visit.response ? (
                    <DescriptionItem mono label={<FormattedMessage {...messages.response} />}>
                      {visit.response}
                    </DescriptionItem>
                  ) : null}
                  <DescriptionItem mono label={<FormattedMessage {...messages.askedFor} />}>
                    <FormattedMessage
                      {...messages.language}
                      values={{ language: visit.language }}
                    />
                  </DescriptionItem>
                  {visit.timeZone ? (
                    <DescriptionItem mono label={<FormattedMessage {...messages.timeZone} />}>
                      {visit.timeZone}
                    </DescriptionItem>
                  ) : null}
                  {visit.loadMs === null ? null : (
                    <DescriptionItem label={<FormattedMessage {...messages.pageLoad} />}>
                      <FormattedMessage
                        {...messages.loadSeconds}
                        values={{
                          seconds: intl.formatNumber(visit.loadMs / 1000, {
                            style: "unit",
                            unit: "second",
                            maximumFractionDigits: 1,
                          }),
                        }}
                      />
                    </DescriptionItem>
                  )}
                </DescriptionList>
              ) : null}
            </Grid>
          </Rows>
        </Box>
      </Rows>
    </Box>
  );
}
