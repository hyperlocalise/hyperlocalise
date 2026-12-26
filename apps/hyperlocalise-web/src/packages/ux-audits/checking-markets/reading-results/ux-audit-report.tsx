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

import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Rows } from "@/components/ui/layout/rows";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { PageHeader } from "@/components/ui/page-header";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAction } from "@/hooks/use-action";
import { formatTimestamp } from "@/lib/time-zone/format-timestamp";

import type { UxAudit } from "../ux-audit";
import { uxAuditMessages as messages } from "../ux-audit.messages";
import type { ProblemActions } from "./problem-page";
import { ReportOverview, type ReportExtras } from "./report-overview";
import { ReportProblems } from "./report-problems";

export type UxAuditReportTab = "overview" | "problems";

function auditedMessage({ devices, includesCheckout }: UxAudit) {
  if (includesCheckout) return messages.auditedWithCheckout;
  if (devices.length > 1) return messages.auditedOnBoth;
  return devices[0] === "desktop" ? messages.auditedOnDesktop : messages.auditedOnPhone;
}

type Repeat = "weekly" | "never";

/** How often the website is audited. */
function RepeatMenu({
  repeats,
  disabled,
  onChange,
}: {
  repeats: boolean;
  disabled: boolean;
  onChange: (repeats: boolean) => void;
}) {
  const intl = useIntl();
  const options: { value: Repeat; label: string }[] = [
    { value: "weekly", label: intl.formatMessage(messages.repeatWeekly) },
    { value: "never", label: intl.formatMessage(messages.repeatNever) },
  ];
  const value: Repeat = repeats ? "weekly" : "never";
  return (
    <Select
      items={options}
      value={value}
      disabled={disabled}
      onValueChange={(next) => {
        if (next && next !== value) onChange(next === "weekly");
      }}
    >
      <SelectTrigger size="sm" aria-label={intl.formatMessage(messages.repeatLabel)}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {options.map((option) => (
          <SelectItem key={option.value} value={option.value}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

/** What an audit found, in tabs. */
export function UxAuditReport({
  audit,
  tab,
  onTabChange,
  onRunAudit,
  onRepeatChange,
  onOpenFinding,
  ...overview
}: ReportExtras &
  Pick<ProblemActions, "onCreateIssue"> & {
    audit: UxAudit;
    tab: UxAuditReportTab;
    onTabChange: (tab: UxAuditReportTab) => void;
    onOpenFinding: (findingId: string) => void;
    onShowUnfinished: () => void;
    onAddCheckout?: () => void;
    /** Left out for people who may not run an audit. */
    onRunAudit?: () => void;
    onRepeatChange?: (repeats: boolean) => Promise<unknown>;
  }) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const repeat = useAction({
    onStart: failure.clear,
    run: async (repeats: boolean) => onRepeatChange?.(repeats),
    onFail: (_repeats, error) => failure.show(intl.formatMessage(messages.repeatFailed), error),
  });
  const audited = intl.formatMessage(auditedMessage(audit), {
    time: audit.finishedAt ? formatTimestamp(audit.finishedAt, intl) : "",
    pages: intl.formatMessage(messages.pageCount, { count: audit.pageCount }),
    markets: intl.formatMessage(messages.marketCount, { count: audit.markets.length }),
  });
  return (
    <Box maxWidth="report" width="full" centered>
      <Rows spacing="3u">
        <PageHeader
          titleVisibility="visible"
          title={audit.site}
          description={
            audit.nextRunAt ? (
              <FormattedMessage
                {...messages.auditedAndNext}
                values={{
                  audited,
                  date: intl.formatDate(audit.nextRunAt, { month: "long", day: "numeric" }),
                }}
              />
            ) : (
              audited
            )
          }
          actions={
            <>
              {onRepeatChange ? (
                <RepeatMenu
                  repeats={audit.nextRunAt !== null}
                  disabled={repeat.isPending}
                  onChange={repeat.start}
                />
              ) : null}
              {onRunAudit ? (
                <Button variant="outline" size="sm" onClick={onRunAudit}>
                  <FormattedMessage {...messages.runAudit} />
                </Button>
              ) : null}
            </>
          }
        />
        {failure.notice}
        <Tabs
          value={tab}
          onValueChange={(next) => onTabChange(next as UxAuditReportTab)}
          spacing="3u"
        >
          <Box border="bottom" paddingBottom="0.5u">
            <TabsList variant="line" aria-label={intl.formatMessage(messages.reportParts)}>
              <TabsTrigger value="overview">
                <FormattedMessage {...messages.tabOverview} />
              </TabsTrigger>
              <TabsTrigger value="problems">
                <FormattedMessage {...messages.tabProblems} />
              </TabsTrigger>
            </TabsList>
          </Box>
          <TabsContent value="overview">
            <ReportOverview
              {...overview}
              audit={audit}
              onOpenFinding={onOpenFinding}
              onShowProblems={() => onTabChange("problems")}
            />
          </TabsContent>
          <TabsContent value="problems">
            <ReportProblems audit={audit} onOpenFinding={onOpenFinding} />
          </TabsContent>
        </Tabs>
      </Rows>
    </Box>
  );
}
