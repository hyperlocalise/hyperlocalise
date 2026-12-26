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
import { PageHeader } from "@/components/ui/page-header";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { formatTimestamp } from "@/lib/time-zone/format-timestamp";

import type { UxAudit } from "../ux-audit";
import { uxAuditMessages as messages } from "../ux-audit.messages";
import type { ProblemActions } from "./problem-page";
import { ReportOverview, type ReportExtras } from "./report-overview";
import { ReportProblems } from "./report-problems";

export type UxAuditReportTab = "overview" | "problems";

function auditedMessage({ devices }: UxAudit) {
  if (devices.length > 1) return messages.auditedOnBoth;
  return devices[0] === "desktop" ? messages.auditedOnDesktop : messages.auditedOnPhone;
}

/** What an audit found, in tabs. */
export function UxAuditReport({
  audit,
  tab,
  onTabChange,
  onRunAudit,
  onOpenFinding,
  ...overview
}: ReportExtras &
  Pick<ProblemActions, "onCreateIssue"> & {
    audit: UxAudit;
    tab: UxAuditReportTab;
    onTabChange: (tab: UxAuditReportTab) => void;
    onOpenFinding: (findingId: string) => void;
    onShowUnfinished: () => void;
    /** Left out for people who may not run an audit. */
    onRunAudit?: () => void;
  }) {
  const intl = useIntl();
  return (
    <Box maxWidth="report" width="full" centered>
      <Rows spacing="3u">
        <PageHeader
          titleVisibility="visible"
          title={audit.site}
          description={
            <FormattedMessage
              {...auditedMessage(audit)}
              values={{
                time: audit.finishedAt ? formatTimestamp(audit.finishedAt, intl) : "",
                pages: intl.formatMessage(messages.pageCount, { count: audit.pageCount }),
                markets: intl.formatMessage(messages.marketCount, { count: audit.markets.length }),
              }}
            />
          }
          actions={
            onRunAudit ? (
              <Button variant="outline" size="sm" onClick={onRunAudit}>
                <FormattedMessage {...messages.runAudit} />
              </Button>
            ) : null
          }
        />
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
