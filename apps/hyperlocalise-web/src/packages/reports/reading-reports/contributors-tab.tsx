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

import { UsdAmount } from "@/packages/reports/showing-figures/usd-amount";
import { useIntl } from "react-intl";

import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { PersonAvatar } from "@/components/ui/person-avatar";
import { Text } from "@/components/ui/typography";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { PostEditBands } from "@/packages/reports/measuring-work/match-bands";

import { contributorsTabMessages as messages } from "./contributors-tab.messages";
import { postEditBandsTableMessages } from "@/packages/reports/showing-figures/post-edit-bands-table.messages";
import {
  formatCount,
  formatDuration,
  formatShare,
  unitLabel,
} from "@/packages/reports/showing-figures/report-format";
import {
  ReportEmpty,
  ReportSection,
  ReportSectionState,
} from "@/packages/reports/showing-figures/report-section";
import { DownloadCsvButton } from "@/packages/reports/showing-figures/download-csv-button";
import { Stat, StatGroup, StatGroupSkeleton } from "@/components/ui/stat";
import { LanguageList } from "@/components/ui/language";
import type { ReportFile, ReportRead } from "@/packages/reports/showing-figures/report-read";
import { PostEditBandsTable } from "@/packages/reports/showing-figures/post-edit-bands-table";
import type { ContributorsReport } from "./contributors-report";
import type { ReportView } from "@/packages/reports/filtering-reports/report-dates";
import type { ReportsUrlState } from "@/packages/reports/filtering-reports/reports-url-state";
import { UnitSwitch } from "@/packages/reports/showing-figures/unit-switch";

/** Units a person changed so much the given text matches under 75%: heavy edits and rewrites. */
function heavilyEdited(bands: PostEditBands) {
  return (bands["50-74"] ?? 0) + (bands.new ?? 0);
}

/**
 * The Contributors tab: each person's finished work, how much of it they kept or rewrote, the
 * time they logged and what it cost. Members without billing access see only their own row.
 */
export function ContributorsTab({
  view,
  contributors,
  pictureOf,
  onDownload,
  onChange,
}: {
  view: ReportView;
  contributors: ReportRead<ContributorsReport>;
  /** Someone's picture, when it is known. */
  pictureOf: (userId: string) => string | null | undefined;
  /** Fetches the table as CSV, with the filters on screen. */
  onDownload: () => Promise<ReportFile>;
  onChange: (change: Partial<ReportsUrlState>) => void;
}) {
  const intl = useIntl();
  const data = contributors.data;
  return (
    <Rows spacing="3u">
      {contributors.isPending && !data ? (
        <StatGroupSkeleton count={3} />
      ) : data ? (
        <StatGroup>
          <Stat
            featured
            label={intl.formatMessage(messages.finished)}
            value={formatCount(intl, data.totals.finished)}
            detail={
              data.totals.finished > 0
                ? intl.formatMessage(messages.unchangedDetail, {
                    share: formatShare(intl, data.totals.unchanged / data.totals.finished),
                  })
                : unitLabel(intl, data.unit)
            }
          />
          {data.financial ? (
            <Stat
              label={intl.formatMessage(messages.spent)}
              value={<UsdAmount value={data.totals.spentUsd} />}
              detail={
                data.totals.unpriced > 0
                  ? intl.formatMessage(messages.unpricedDetail, { count: data.totals.unpriced })
                  : undefined
              }
            />
          ) : null}
          <Stat
            label={intl.formatMessage(messages.people)}
            value={formatCount(intl, data.totals.people)}
          />
        </StatGroup>
      ) : null}
      {data && !data.financial ? (
        <Text size="small" tone="subtle">
          {intl.formatMessage(messages.ownWorkOnly)}
        </Text>
      ) : null}
      <Row
        spacing="1.5u"
        alignX="spaceBetween"
        alignY="center"
        wrap="wrap"
        constrainChildren={false}
      >
        <UnitSwitch value={view.state.unit} onChange={(unit) => onChange({ unit })} />
        <DownloadCsvButton download={onDownload} />
      </Row>
      <ReportSectionState query={contributors}>
        {(report) =>
          report.rows.length === 0 ? (
            <ReportEmpty description={intl.formatMessage(messages.noContributors)} />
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
                    <TableHead>{intl.formatMessage(messages.personColumn)}</TableHead>
                    <TableHead>{intl.formatMessage(messages.languagesColumn)}</TableHead>
                    <TableHead numeric>{intl.formatMessage(messages.finishedColumn)}</TableHead>
                    <TableHead numeric>{intl.formatMessage(messages.unchangedColumn)}</TableHead>
                    <TableHead numeric>{intl.formatMessage(messages.heavyEditColumn)}</TableHead>
                    <TableHead numeric>{intl.formatMessage(messages.timeColumn)}</TableHead>
                    {report.financial ? (
                      <TableHead numeric>{intl.formatMessage(messages.spentColumn)}</TableHead>
                    ) : null}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {report.rows.map((row) => (
                    <TableRow key={row.userId}>
                      <TableCell>
                        <Row spacing="1u" alignY="center">
                          <PersonAvatar
                            userId={row.userId}
                            name={row.person ?? intl.formatMessage(messages.removedMember)}
                            avatarUrl={pictureOf(row.userId)}
                          />
                          {row.person ?? intl.formatMessage(messages.removedMember)}
                        </Row>
                      </TableCell>
                      <TableCell>
                        <LanguageList locales={row.languages} show="code" limit={3} />
                      </TableCell>
                      <TableCell numeric>{formatCount(intl, row.finished)}</TableCell>
                      <TableCell numeric>{formatCount(intl, row.unchanged)}</TableCell>
                      <TableCell numeric>
                        {formatCount(intl, heavilyEdited(row.postEditBands))}
                      </TableCell>
                      <TableCell numeric>{formatDuration(intl, row.minutes)}</TableCell>
                      {report.financial ? (
                        <TableCell numeric>
                          <UsdAmount value={row.spentUsd} />
                        </TableCell>
                      ) : null}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              {report.totals.finished > 0 ? (
                <ReportSection
                  title={intl.formatMessage(postEditBandsTableMessages.postEditTitle)}
                  description={intl.formatMessage(postEditBandsTableMessages.postEditDetail, {
                    unit: unitLabel(intl, report.unit),
                  })}
                >
                  <PostEditBandsTable
                    bands={report.totals.postEditBands}
                    total={report.totals.finished}
                  />
                </ReportSection>
              ) : null}
            </>
          )
        }
      </ReportSectionState>
    </Rows>
  );
}
