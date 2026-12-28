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
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { Rows } from "@/components/ui/layout/rows";
import { Section } from "@/components/ui/section";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  TableRowHeader,
} from "@/components/ui/table";
import { Text } from "@/components/ui/typography";
import type { MemoryImportIssue } from "../memory-import-review";

import { memoryImportOutcomeMessages as messages } from "../memory-import-outcome.messages";
import { ImportSkipReason } from "../explaining-skips/import-skip-reason";

/** How many row numbers one problem lists. The downloaded report has them all. */
const LISTED_ROWS = 10;

const FIXES: Partial<Record<string, MessageDescriptor>> = {
  missing_text: messages.fixMissingText,
  invalid_locale: messages.fixInvalidLocale,
  invalid_tu: messages.fixInvalidUnit,
  source_exists: messages.fixSourceExists,
  repeated_in_file: messages.fixRepeated,
  key_conflict: messages.fixKeyConflict,
  same_locale: messages.fixSameLocale,
  locale_skipped: messages.fixLocaleSkipped,
  over_limit: messages.fixOverLimit,
  changed_meanwhile: messages.fixTryAgain,
};

/** Problems with the file itself, which stop the whole import. */
const FILE_PROBLEMS: Partial<Record<string, { title: MessageDescriptor; fix: MessageDescriptor }>> =
  {
    invalid_tmx: { title: messages.unreadable, fix: messages.fixUnreadable },
    invalid_xliff: { title: messages.unreadable, fix: messages.fixUnreadable },
    invalid_xlsx: { title: messages.unreadable, fix: messages.fixUnreadable },
    invalid_csv: { title: messages.unreadable, fix: messages.fixUnreadable },
    missing_columns: { title: messages.missingColumns, fix: messages.fixMissingColumns },
    empty_workbook: { title: messages.emptyWorkbook, fix: messages.fixEmptyWorkbook },
    unsupported_xliff_version: {
      title: messages.unsupportedVersion,
      fix: messages.fixUnsupportedVersion,
    },
    missing_target_locale: { title: messages.missingTarget, fix: messages.fixMissingTarget },
  };

function IssueRows({ issue }: { issue: MemoryImportIssue }) {
  const intl = useIntl();
  if (FILE_PROBLEMS[issue.code]) return <FormattedMessage {...messages.wholeFile} />;
  if (issue.rows.length === 0) {
    return <FormattedMessage {...messages.unknownRows} values={{ count: issue.units }} />;
  }
  const listed = issue.rows.slice(0, LISTED_ROWS);
  const rows = intl.formatList(
    listed.map((row) => intl.formatNumber(row, { useGrouping: false })),
    { type: "unit" },
  );
  const more = Math.max(issue.units, issue.rows.length) - listed.length;
  return more > 0 ? (
    <FormattedMessage {...messages.moreRows} values={{ rows, count: more }} />
  ) : (
    rows
  );
}

/** What kept units out of the memory, one line for each problem, with where and how to fix it. */
export function ImportIssues({ issues, format }: { issues: MemoryImportIssue[]; format: string }) {
  const intl = useIntl();
  if (issues.length === 0) return null;
  const rowsColumn =
    format === "csv" || format === "xlsx" ? messages.rowsColumn : messages.unitsColumn;
  return (
    <Section title={<FormattedMessage {...messages.issuesTitle} />}>
      <Table
        frame="outline"
        stackBelow="medium"
        aria-label={intl.formatMessage(messages.issuesTitle)}
      >
        <TableHeader background="muted">
          <TableRow>
            <TableHead>
              <FormattedMessage {...messages.issueColumn} />
            </TableHead>
            <TableHead>
              <FormattedMessage {...rowsColumn} />
            </TableHead>
            <TableHead>
              <FormattedMessage {...messages.fixColumn} />
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {issues.map((issue) => {
            const problem = FILE_PROBLEMS[issue.code];
            return (
              <TableRow key={`${issue.code}-${issue.locale ?? ""}`} alignY="top">
                <TableRowHeader overflow="anywhere">
                  <Rows spacing="0.5u">
                    {problem ? (
                      <FormattedMessage {...problem.title} />
                    ) : (
                      <ImportSkipReason reason={issue.code} locale={issue.locale} />
                    )}
                    {issue.details.map((detail) => (
                      <Text key={detail} size="small" tone="subtle" weight="regular">
                        {detail}
                      </Text>
                    ))}
                  </Rows>
                </TableRowHeader>
                <TableCell label={<FormattedMessage {...rowsColumn} />}>
                  <IssueRows issue={issue} />
                </TableCell>
                <TableCell overflow="anywhere" label={<FormattedMessage {...messages.fixColumn} />}>
                  <FormattedMessage {...(problem?.fix ?? FIXES[issue.code] ?? messages.fixOther)} />
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </Section>
  );
}
