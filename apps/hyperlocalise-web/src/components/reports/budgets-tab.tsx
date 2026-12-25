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
"use client";

import { Column } from "@/components/ui/layout/column";
import { useState } from "react";
import { useIntl } from "react-intl";

import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Text } from "@/components/ui/typography";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Meter, type MeterTone } from "@/components/ui/meter";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

import { budgetsTabMessages as messages } from "./budgets-tab.messages";
import { formatUsd } from "./report-format";
import { DownloadCsvButton, ReportEmpty, ReportSectionState } from "./report-section";
import { useReportCsv, useBudgets, type ReportSettings } from "./reports-queries";
import { budgetsQuery } from "./reports-section-queries";
import { SetBudgetDialog } from "./set-budget-dialog";

type BudgetStatus = "on_track" | "over_80" | "forecast_over" | "over_budget";

const STATUS_MESSAGES = {
  on_track: messages.status_on_track,
  over_80: messages.status_over_80,
  forecast_over: messages.status_forecast_over,
  over_budget: messages.status_over_budget,
} satisfies Record<BudgetStatus, unknown>;

const STATUS_STYLES: Record<
  BudgetStatus,
  { bar: MeterTone; badge: "secondary" | "warning" | "destructive" }
> = {
  on_track: { bar: "primary", badge: "secondary" },
  over_80: { bar: "warning", badge: "warning" },
  forecast_over: { bar: "critical", badge: "destructive" },
  over_budget: { bar: "critical", badge: "destructive" },
};

export function BudgetsTab({
  organizationSlug,
  settings,
  projectId,
}: {
  organizationSlug: string;
  settings: ReportSettings;
  projectId: string | null;
}) {
  const intl = useIntl();
  const csv = useReportCsv(organizationSlug);
  const budgets = useBudgets(organizationSlug, projectId);
  const savedMark = useDoneMark();
  const [editing, setEditing] = useState(false);
  return (
    <Rows spacing="3u">
      <Row
        spacing="1.5u"
        alignX="spaceBetween"
        alignY="center"
        wrap="wrap"
        constrainChildren={false}
      >
        {settings.canManage ? (
          <Row spacing="1u" alignY="center" constrainChildren={false} width="auto">
            <Button variant="outline" onClick={() => setEditing(true)}>
              {intl.formatMessage(messages.setBudget)}
            </Button>
            {savedMark.markAt()}
          </Row>
        ) : (
          <Text tagName="span" size="inherit" />
        )}
        <DownloadCsvButton download={() => csv.section("budgets", budgetsQuery(projectId))} />
      </Row>
      <ReportSectionState query={budgets}>
        {(data) => {
          const rows = data;
          if (rows.length === 0)
            return <ReportEmpty description={intl.formatMessage(messages.noBudgets)} />;
          return (
            <>
              <Table
                density="compact"
                rowHover
                aria-label={intl.formatMessage(messages.tableLabel)}
              >
                <TableHeader>
                  <TableRow>
                    <TableHead>{intl.formatMessage(messages.projectColumn)}</TableHead>
                    <TableHead numeric>{intl.formatMessage(messages.budgetColumn)}</TableHead>
                    <TableHead numeric>{intl.formatMessage(messages.spentColumn)}</TableHead>
                    <TableHead numeric>{intl.formatMessage(messages.toComeColumn)}</TableHead>
                    <TableHead numeric>{intl.formatMessage(messages.forecastColumn)}</TableHead>
                    <TableHead numeric>{intl.formatMessage(messages.remainingColumn)}</TableHead>
                    <TableHead>{intl.formatMessage(messages.statusColumn)}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((row) => {
                    const budget = Number(row.budgetUsd);
                    const share = budget > 0 ? Math.min(1, Number(row.forecastUsd) / budget) : 1;
                    const style = STATUS_STYLES[row.status];
                    return (
                      <TableRow key={row.projectId}>
                        <TableCell>
                          <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false}>
                            {row.projectName}
                            {savedMark.markAt(row.projectId)}
                          </Row>
                        </TableCell>
                        <TableCell numeric>{formatUsd(intl, row.budgetUsd)}</TableCell>
                        <TableCell numeric>{formatUsd(intl, row.spentUsd)}</TableCell>
                        <TableCell numeric>
                          {Number(row.stillToComeUsd) === 0 && row.incomplete
                            ? intl.formatMessage(messages.notPriced)
                            : formatUsd(intl, row.stillToComeUsd)}
                          {row.incomplete ? (
                            <Tooltip>
                              <TooltipTrigger
                                render={
                                  <Text
                                    tagName="span"
                                    size="inherit"
                                    role="img"
                                    aria-label={intl.formatMessage(messages.incomplete)}
                                  />
                                }
                              >
                                {" "}
                                *
                              </TooltipTrigger>
                              <TooltipContent>
                                {intl.formatMessage(messages.incomplete)}
                              </TooltipContent>
                            </Tooltip>
                          ) : null}
                        </TableCell>
                        <TableCell numeric>{formatUsd(intl, row.forecastUsd)}</TableCell>
                        <TableCell numeric>{formatUsd(intl, row.remainingUsd)}</TableCell>
                        <TableCell>
                          <Row spacing="1.5u" alignY="center" width="auto">
                            <Column tagName="span" width="7rem" alignY="center">
                              <Meter size="large" value={share} max={1} tone={style.bar} />
                            </Column>
                            <Badge variant={style.badge}>
                              {intl.formatMessage(STATUS_MESSAGES[row.status])}
                            </Badge>
                          </Row>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
              {rows.some((row) => row.incomplete) ? (
                <Text size="small" tone="subtle">
                  * {intl.formatMessage(messages.incomplete)}
                </Text>
              ) : null}
              <Text size="small" tone="subtle">
                {intl.formatMessage(messages.note)}
              </Text>
            </>
          );
        }}
      </ReportSectionState>
      {editing ? (
        <SetBudgetDialog
          organizationSlug={organizationSlug}
          settings={settings}
          projectId={projectId}
          onSaved={(savedId) => {
            // Another project's budget has no row here while the page shows one project.
            const inTable = projectId === null || projectId === savedId;
            savedMark.show(intl.formatMessage(doneMarkMessages.saved), inTable ? savedId : "");
          }}
          onClose={() => setEditing(false)}
        />
      ) : null}
    </Rows>
  );
}
