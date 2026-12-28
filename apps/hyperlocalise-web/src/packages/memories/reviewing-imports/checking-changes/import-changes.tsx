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
import { contentLang } from "@/lib/i18n/content-language";
import { MessageText } from "@/packages/strings/showing-messages/message-text";
import { RevisionDiffText } from "@/packages/strings/showing-messages/changed-message-text";
import { FormattedMessage, useIntl } from "react-intl";

import { Badge } from "@/components/ui/badge";
import { List } from "@/components/ui/list";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Section } from "@/components/ui/section";
import { Stat, StatGroup } from "@/components/ui/stat";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Text } from "@/components/ui/typography";
import { Language } from "@/components/ui/language";
import type { MemoryImportSampleChange, MemoryImportSummary } from "../memory-import-review";

import { memoryImportReviewMessages as messages } from "../memory-import-review.messages";
import { ImportSkipReason } from "../explaining-skips/import-skip-reason";

const CHANGES = {
  new: { message: messages.changeNew, variant: "success" },
  updated: { message: messages.changeUpdated, variant: "warning" },
  skipped: { message: messages.changeSkipped, variant: "secondary" },
} as const;

/** How many entries an import adds and changes, and how many units it leaves out. */
export function ImportSummaryStats({ summary }: { summary: MemoryImportSummary }) {
  const intl = useIntl();
  const stats = [
    [messages.newUnits, summary.new],
    [messages.updatedUnits, summary.updated],
    [messages.unchangedUnits, summary.unchanged],
    [messages.skippedUnits, summary.skipped],
  ] as const;
  return (
    <StatGroup minColumns={2}>
      {stats.map(([label, value]) => (
        <Stat key={label.id} label={intl.formatMessage(label)} value={intl.formatNumber(value)} />
      ))}
    </StatGroup>
  );
}

/** The reasons an import leaves units out, the most frequent first. */
export function ImportSkippedReasons({ summary }: { summary: MemoryImportSummary }) {
  const intl = useIntl();
  if (summary.skipped === 0) return null;
  return (
    <Section
      title={<FormattedMessage {...messages.skippedTitle} values={{ count: summary.skipped }} />}
    >
      <List variant="divided" frame="outline">
        {summary.skippedReasons.map(({ reason, locale, units }) => (
          <Box tagName="li" key={`${reason}-${locale ?? ""}`} paddingX="1.5u" paddingY="1u">
            <Row spacing="2u" alignX="spaceBetween">
              <Text tagName="span" size="small">
                <ImportSkipReason reason={reason} locale={locale} />
              </Text>
              <Text tagName="span" size="small" tone="subtle" numeric="tabular">
                {intl.formatNumber(units)}
              </Text>
            </Row>
          </Box>
        ))}
      </List>
    </Section>
  );
}

function SampleTranslation({ sample }: { sample: MemoryImportSampleChange }) {
  if (!sample.previousTargetText) return sample.targetText;
  if (sample.change === "updated") {
    return (
      <Text
        tagName="span"
        size="small"
        dir="auto"
        lang={contentLang(sample.targetLocale)}
        breakBehavior="anywhere"
      >
        <RevisionDiffText
          before={sample.previousTargetText}
          after={sample.targetText}
          locale={sample.targetLocale}
        />
      </Text>
    );
  }
  return (
    <Rows spacing="0.5u">
      <Text tagName="span" size="small">
        <MessageText text={sample.targetText} />
      </Text>
      {sample.change === "skipped" ? (
        <Text tagName="span" size="small" tone="subtle">
          <FormattedMessage
            {...messages.keptTranslation}
            values={{ text: sample.previousTargetText }}
          />
        </Text>
      ) : null}
    </Rows>
  );
}

/** A few of the units an import adds, changes or leaves out. */
export function ImportSampleChanges({ samples }: { samples: MemoryImportSampleChange[] }) {
  const intl = useIntl();
  if (samples.length === 0) return null;
  return (
    <Section title={<FormattedMessage {...messages.sampleTitle} />}>
      <Table
        frame="outline"
        stackBelow="medium"
        aria-label={intl.formatMessage(messages.sampleTitle)}
      >
        <TableHeader background="muted">
          <TableRow>
            <TableHead width="narrow">
              <FormattedMessage {...messages.changeColumn} />
            </TableHead>
            <TableHead>
              <FormattedMessage {...messages.sourceColumn} />
            </TableHead>
            <TableHead>
              <FormattedMessage {...messages.translationColumn} />
            </TableHead>
            <TableHead width="narrow">
              <FormattedMessage {...messages.localeColumn} />
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {samples.map((sample, index) => {
            const change = CHANGES[sample.change];
            return (
              <TableRow key={index} alignY="top">
                <TableCell label={<FormattedMessage {...messages.changeColumn} />}>
                  <Badge variant={change.variant}>
                    <FormattedMessage {...change.message} />
                  </Badge>
                </TableCell>
                <TableCell
                  overflow="anywhere"
                  label={<FormattedMessage {...messages.sourceColumn} />}
                >
                  <MessageText text={sample.sourceText} />
                </TableCell>
                <TableCell
                  overflow="anywhere"
                  label={<FormattedMessage {...messages.translationColumn} />}
                >
                  <SampleTranslation sample={sample} />
                </TableCell>
                <TableCell label={<FormattedMessage {...messages.localeColumn} />}>
                  <Language locale={sample.targetLocale} show="name" />
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </Section>
  );
}
