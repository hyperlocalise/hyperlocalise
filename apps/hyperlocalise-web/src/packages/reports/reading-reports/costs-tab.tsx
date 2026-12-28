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

import { NoValue } from "@/components/ui/no-value";
import { UsdAmount } from "@/packages/reports/showing-figures/usd-amount";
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
import { describeChange } from "@/packages/reports/measuring-work/report-period";

import { costsTabMessages as messages } from "./costs-tab.messages";
import { formatUsd, statCardChange } from "@/packages/reports/showing-figures/report-format";
import { ReportEmpty, ReportSectionState } from "@/packages/reports/showing-figures/report-section";
import { DownloadCsvButton } from "@/packages/reports/showing-figures/download-csv-button";
import { Stat, StatGroup, StatGroupSkeleton } from "@/components/ui/stat";
import { reportSectionMessages } from "@/packages/reports/showing-figures/report-section.messages";
import type { ReportFile, ReportRead } from "@/packages/reports/showing-figures/report-read";
import type { CostsReport } from "./costs-report";

/** AI charged outside any project, shown as its own row when there is any. */
function hasOutsideProjects(data: { outsideProjects: { aiUsd: string } | null }) {
  return Number(data.outsideProjects?.aiUsd ?? 0) > 0;
}

/** The Costs report: what people and AI cost, by project. */
export function CostsTab({
  costs,
  onDownload,
}: {
  costs: ReportRead<CostsReport>;
  /** Fetches the table as CSV, with the filters on screen. */
  onDownload: () => Promise<ReportFile>;
}) {
  const intl = useIntl();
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
            value={<UsdAmount value={costs.data.totals.aiUsd} />}
            hint={intl.formatMessage(messages.aiDetail)}
          />
        </StatGroup>
      ) : null}
      <Row spacing="0" alignX="end">
        <DownloadCsvButton download={onDownload} />
      </Row>
      <ReportSectionState query={costs}>
        {(data) => (
          <>
            {data.rows.length === 0 && !hasOutsideProjects(data) ? (
              <ReportEmpty description={intl.formatMessage(messages.noCosts)} />
            ) : (
              <Table
                stickyFirstColumn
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
                      <TableCell numeric>
                        <UsdAmount value={row.peopleUsd} />
                      </TableCell>
                      <TableCell numeric>
                        <UsdAmount value={row.aiOnTasksUsd} />
                      </TableCell>
                      <TableCell numeric>
                        <UsdAmount value={row.aiOutsideTasksUsd} />
                      </TableCell>
                      <TableCell numeric>
                        <UsdAmount value={row.totalUsd} />
                      </TableCell>
                    </TableRow>
                  ))}
                  {data.outsideProjects && hasOutsideProjects(data) ? (
                    <TableRow>
                      <TableCell tone="subtle">
                        {intl.formatMessage(messages.outsideProjects)}
                      </TableCell>
                      <TableCell numeric>
                        <NoValue />
                      </TableCell>
                      <TableCell numeric>
                        <UsdAmount value={data.outsideProjects.aiOnTasksUsd} />
                      </TableCell>
                      <TableCell numeric>
                        <UsdAmount value={data.outsideProjects.aiOutsideTasksUsd} />
                      </TableCell>
                      <TableCell numeric>
                        <UsdAmount value={data.outsideProjects.aiUsd} />
                      </TableCell>
                    </TableRow>
                  ) : null}
                  <TableRow weight="medium">
                    <TableCell>{intl.formatMessage(reportSectionMessages.total)}</TableCell>
                    <TableCell numeric>
                      <UsdAmount value={data.totals.peopleUsd} />
                    </TableCell>
                    <TableCell numeric>
                      <UsdAmount value={data.totals.aiOnTasksUsd} />
                    </TableCell>
                    <TableCell numeric>
                      <UsdAmount value={data.totals.aiOutsideTasksUsd} />
                    </TableCell>
                    <TableCell numeric>
                      <UsdAmount value={data.totals.totalUsd} />
                    </TableCell>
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
