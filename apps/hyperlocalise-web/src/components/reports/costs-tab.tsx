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

import { useIntl } from "react-intl";

import { Text } from "@/components/ui/typography";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { describeChange } from "@/lib/reporting/report-period";

import { costsTabMessages as messages } from "./costs-tab.messages";
import { formatUsd, statCardChange } from "./report-format";
import { DownloadCsvButton, ReportEmpty, ReportSectionState } from "./report-section";
import { Stat, StatGroup, StatGroupSkeleton } from "@/components/ui/stat";
import { reportsPageMessages as pageMessages } from "./reports-page.messages";
import { useReportCsv, useCosts } from "./reports-queries";
import { costsQuery, type SectionInput } from "./reports-section-queries";

/** AI charged outside any project, shown as its own row when there is any. */
function hasOutsideProjects(data: { outsideProjects: { aiUsd: string } | null }) {
  return Number(data.outsideProjects?.aiUsd ?? 0) > 0;
}

export function CostsTab({ input }: { input: SectionInput }) {
  const intl = useIntl();
  const csv = useReportCsv(input.organizationSlug);
  const costs = useCosts(input);
  return (
    <Rows spacing="3u">
      {costs.isPending && !costs.data ? (
        <StatGroupSkeleton count={3} />
      ) : costs.data ? (
        <StatGroup>
          <Stat
            featured
            label={intl.formatMessage(messages.totalSpent)}
            value={formatUsd(intl, costs.data.totals.totalUsd)}
            {...statCardChange(
              intl,
              describeChange({
                current: Number(costs.data.totals.totalUsd),
                previous: Number(costs.data.previousTotalUsd),
                hasEarlierData: costs.data.period.hasEarlierData,
              }),
              costs.data.period.days,
              (amount) => formatUsd(intl, amount.toFixed(8)),
            )}
          />
          <Stat
            label={intl.formatMessage(messages.people)}
            value={formatUsd(intl, costs.data.totals.peopleUsd)}
            hint={intl.formatMessage(messages.peopleDetail)}
          />
          <Stat
            label={intl.formatMessage(messages.ai)}
            value={formatUsd(intl, costs.data.totals.aiUsd)}
            hint={intl.formatMessage(messages.aiDetail)}
          />
        </StatGroup>
      ) : null}
      <Row spacing="0" alignX="end">
        <DownloadCsvButton download={() => csv.section("costs", costsQuery(input))} />
      </Row>
      <ReportSectionState query={costs}>
        {(data) => (
          <>
            {data.rows.length === 0 && !hasOutsideProjects(data) ? (
              <ReportEmpty description={intl.formatMessage(messages.noCosts)} />
            ) : (
              <Table
                density="compact"
                rowHover
                aria-label={intl.formatMessage(messages.tableLabel)}
              >
                <TableHeader>
                  <TableRow>
                    <TableHead>{intl.formatMessage(messages.projectColumn)}</TableHead>
                    <TableHead numeric>{intl.formatMessage(messages.people)}</TableHead>
                    <TableHead numeric>{intl.formatMessage(messages.aiOnTasks)}</TableHead>
                    <TableHead numeric>{intl.formatMessage(messages.aiOutsideTasks)}</TableHead>
                    <TableHead numeric>{intl.formatMessage(messages.totalColumn)}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.rows.map((row) => (
                    <TableRow key={row.projectId}>
                      <TableCell>{row.projectName}</TableCell>
                      <TableCell numeric>{formatUsd(intl, row.peopleUsd)}</TableCell>
                      <TableCell numeric>{formatUsd(intl, row.aiOnTasksUsd)}</TableCell>
                      <TableCell numeric>{formatUsd(intl, row.aiOutsideTasksUsd)}</TableCell>
                      <TableCell numeric>{formatUsd(intl, row.totalUsd)}</TableCell>
                    </TableRow>
                  ))}
                  {data.outsideProjects && hasOutsideProjects(data) ? (
                    <TableRow>
                      <TableCell tone="subtle">
                        {intl.formatMessage(messages.outsideProjects)}
                      </TableCell>
                      <TableCell numeric>{formatUsd(intl, null)}</TableCell>
                      <TableCell numeric>
                        {formatUsd(intl, data.outsideProjects.aiOnTasksUsd)}
                      </TableCell>
                      <TableCell numeric>
                        {formatUsd(intl, data.outsideProjects.aiOutsideTasksUsd)}
                      </TableCell>
                      <TableCell numeric>{formatUsd(intl, data.outsideProjects.aiUsd)}</TableCell>
                    </TableRow>
                  ) : null}
                  <TableRow weight="medium">
                    <TableCell>{intl.formatMessage(pageMessages.total)}</TableCell>
                    <TableCell numeric>{formatUsd(intl, data.totals.peopleUsd)}</TableCell>
                    <TableCell numeric>{formatUsd(intl, data.totals.aiOnTasksUsd)}</TableCell>
                    <TableCell numeric>{formatUsd(intl, data.totals.aiOutsideTasksUsd)}</TableCell>
                    <TableCell numeric>{formatUsd(intl, data.totals.totalUsd)}</TableCell>
                  </TableRow>
                </TableBody>
              </Table>
            )}
            <Rows spacing="0.5u" textSize="small" textTone="subtle">
              {data.totals.aiUsd === null ? (
                <Text size="inherit">{intl.formatMessage(messages.aiByLanguage)}</Text>
              ) : null}
              {data.unpriced > 0 ? (
                <Text size="inherit">
                  {intl.formatMessage(messages.unpriced, { count: data.unpriced })}
                </Text>
              ) : null}
              {data.pendingAi > 0 ? (
                <Text size="inherit">
                  {intl.formatMessage(messages.pendingAi, { count: data.pendingAi })}
                </Text>
              ) : null}
            </Rows>
          </>
        )}
      </ReportSectionState>
    </Rows>
  );
}
