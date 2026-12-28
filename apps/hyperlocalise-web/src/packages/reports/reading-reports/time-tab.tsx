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

import { type ReactNode, useState } from "react";
import { useIntl } from "react-intl";

import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { Button } from "@/components/ui/button";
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

import {
  formatDuration,
  statCardChange,
  stepLabel,
  taskStepLabel,
} from "@/packages/reports/showing-figures/report-format";
import {
  ReportEmpty,
  ReportPager,
  ReportSectionState,
} from "@/packages/reports/showing-figures/report-section";
import { DownloadCsvButton } from "@/packages/reports/showing-figures/download-csv-button";
import { Stat, StatGroup, StatGroupSkeleton } from "@/components/ui/stat";
import { Language } from "@/components/ui/language";
import type { ReportFile, ReportRead } from "@/packages/reports/showing-figures/report-read";
import type { TimeReport } from "./time-report";
import type { ReportView } from "@/packages/reports/filtering-reports/report-dates";
import type { ReportsUrlState } from "@/packages/reports/filtering-reports/reports-url-state";
import { timeTabMessages as messages } from "./time-tab.messages";
import { logTimeDialogMessages } from "@/packages/reports/logging-time/log-time-dialog.messages";

/** The Time report: the time people logged on tasks. */
export function TimeTab({
  view,
  time,
  canLogTime,
  onDownload,
  renderLogTimeDialog,
  onChange,
}: {
  view: ReportView;
  time: ReportRead<TimeReport>;
  canLogTime: boolean;
  /** Fetches the table as CSV, with the filters on screen. */
  onDownload: () => Promise<ReportFile>;
  /** The form for logging time (`LogTimeDialog`), shown while it is open. */
  renderLogTimeDialog: (props: { onSaved: () => void; onClose: () => void }) => ReactNode;
  onChange: (change: Partial<ReportsUrlState>) => void;
}) {
  const intl = useIntl();
  const addedMark = useDoneMark();
  const [logging, setLogging] = useState(false);
  return (
    <Rows spacing="3u">
      {time.isPending && !time.data ? (
        <StatGroupSkeleton count={3} />
      ) : time.data ? (
        <StatGroup>
          <Stat
            featured
            label={intl.formatMessage(messages.timeLogged)}
            value={formatDuration(intl, time.data.logged.totals.minutes)}
            {...statCardChange(
              intl,
              describeChange({
                current: time.data.logged.totals.minutes,
                previous: time.data.logged.previousMinutes,
                hasEarlierData: time.data.period.hasEarlierData,
              }),
              time.data.period.days,
              (minutes) => formatDuration(intl, minutes),
            )}
          />
          <Stat
            label={intl.formatMessage(messages.peopleWhoLogged)}
            value={intl.formatNumber(time.data.logged.totals.people)}
            detail={intl.formatMessage(messages.acrossTasks, {
              count: time.data.logged.totals.tasks,
            })}
          />
          {/* Automated time is workspace activity, shown with the rest of Reports to billing roles. */}
          {time.data.automated ? (
            <Stat
              label={intl.formatMessage(messages.automatedTime)}
              value={formatDuration(
                intl,
                (time.data.automated.taskRuns.milliseconds +
                  time.data.automated.workflowSteps.reduce(
                    (sum, row) => sum + row.milliseconds,
                    0,
                  )) /
                  60_000,
              )}
              detail={[
                intl.formatMessage(messages.runs, {
                  count:
                    time.data.automated.taskRuns.runs +
                    time.data.automated.workflowSteps.reduce((sum, row) => sum + row.runs, 0),
                }),
                view.state.jobId || view.state.targetLocale
                  ? intl.formatMessage(messages.automatedFiltersNote)
                  : null,
              ]
                .filter(Boolean)
                .join(". ")}
            />
          ) : null}
        </StatGroup>
      ) : null}
      <Row
        spacing="1.5u"
        alignX="spaceBetween"
        alignY="center"
        wrap="wrap"
        constrainChildren={false}
      >
        {canLogTime ? (
          <Row spacing="1u" alignY="center" constrainChildren={false} width="auto">
            <Button onClick={() => setLogging(true)}>{intl.formatMessage(messages.logTime)}</Button>
            {addedMark.markAt()}
          </Row>
        ) : (
          <Text tagName="span" size="inherit" />
        )}
        <DownloadCsvButton download={onDownload} />
      </Row>
      <ReportSectionState query={time}>
        {(data) =>
          data.logged.rows.length === 0 ? (
            <ReportEmpty description={intl.formatMessage(messages.noTime)} />
          ) : (
            <>
              <Table
                stickyFirstColumn
                density="compact"
                rowHover
                aria-label={intl.formatMessage(messages.tableLabel)}
              >
                <TableHeader>
                  <TableRow>
                    <TableHead>{intl.formatMessage(logTimeDialogMessages.taskColumn)}</TableHead>
                    <TableHead>{intl.formatMessage(messages.taskStepColumn)}</TableHead>
                    <TableHead>{intl.formatMessage(messages.costedAsColumn)}</TableHead>
                    <TableHead>
                      {intl.formatMessage(logTimeDialogMessages.languageColumn)}
                    </TableHead>
                    <TableHead numeric>{intl.formatMessage(messages.timeColumn)}</TableHead>
                    <TableHead numeric>{intl.formatMessage(messages.peopleColumn)}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.logged.rows.map((row) => (
                    <TableRow key={`${row.jobId}:${row.step}:${row.targetLocale}`}>
                      <TableCell>
                        {row.jobTitle ?? intl.formatMessage(messages.deletedTask)}
                      </TableCell>
                      <TableCell>{taskStepLabel(intl, row.taskStep)}</TableCell>
                      <TableCell>{stepLabel(intl, row.step)}</TableCell>
                      <TableCell>
                        <Language locale={row.targetLocale} />
                      </TableCell>
                      <TableCell numeric>{formatDuration(intl, row.minutes)}</TableCell>
                      <TableCell numeric>{intl.formatNumber(row.people)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              <ReportPager
                page={data.logged.page}
                pageSize={data.logged.pageSize}
                total={data.logged.rowCount}
                onPage={(page) => onChange({ page })}
              />
            </>
          )
        }
      </ReportSectionState>
      {logging
        ? renderLogTimeDialog({
            onSaved: () => addedMark.show(intl.formatMessage(doneMarkMessages.added)),
            onClose: () => setLogging(false),
          })
        : null}
    </Rows>
  );
}
