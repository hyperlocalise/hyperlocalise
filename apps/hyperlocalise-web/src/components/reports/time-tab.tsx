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

import { useState } from "react";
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
import { describeChange } from "@/lib/reporting/report-period";

import { LogTimeDialog } from "./log-time-dialog";
import { formatDuration, statCardChange, stepLabel, taskStepLabel } from "./report-format";
import { DownloadCsvButton, ReportEmpty, ReportPager, ReportSectionState } from "./report-section";
import { Stat, StatGroup, StatGroupSkeleton } from "@/components/ui/stat";
import { Language } from "@/components/ui/language";
import { useReportCsv, useLoggedTime, type ReportSettings } from "./reports-queries";
import { loggedTimeQuery, type SectionInput } from "./reports-section-queries";
import type { ReportsUrlState } from "./reports-url-state";
import { timeTabMessages as messages } from "./time-tab.messages";

export function TimeTab({
  input,
  settings,
  onChange,
}: {
  input: SectionInput;
  settings: ReportSettings;
  onChange: (change: Partial<ReportsUrlState>) => void;
}) {
  const intl = useIntl();
  const csv = useReportCsv(input.organizationSlug);
  const time = useLoggedTime(input);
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
                input.state.jobId || input.state.targetLocale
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
        {settings.canLogTime ? (
          <Row spacing="1u" alignY="center" constrainChildren={false} width="auto">
            <Button onClick={() => setLogging(true)}>{intl.formatMessage(messages.logTime)}</Button>
            {addedMark.markAt()}
          </Row>
        ) : (
          <Text tagName="span" size="inherit" />
        )}
        <DownloadCsvButton download={() => csv.section("time", loggedTimeQuery(input))} />
      </Row>
      <ReportSectionState query={time}>
        {(data) =>
          data.logged.rows.length === 0 ? (
            <ReportEmpty description={intl.formatMessage(messages.noTime)} />
          ) : (
            <>
              <Table
                density="compact"
                rowHover
                aria-label={intl.formatMessage(messages.tableLabel)}
              >
                <TableHeader>
                  <TableRow>
                    <TableHead>{intl.formatMessage(messages.taskColumn)}</TableHead>
                    <TableHead>{intl.formatMessage(messages.taskStepColumn)}</TableHead>
                    <TableHead>{intl.formatMessage(messages.costedAsColumn)}</TableHead>
                    <TableHead>{intl.formatMessage(messages.languageColumn)}</TableHead>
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
      {logging ? (
        <LogTimeDialog
          organizationSlug={input.organizationSlug}
          settings={settings}
          projectId={input.state.projectId}
          onSaved={() => addedMark.show(intl.formatMessage(doneMarkMessages.added))}
          onClose={() => setLogging(false)}
        />
      ) : null}
    </Rows>
  );
}
