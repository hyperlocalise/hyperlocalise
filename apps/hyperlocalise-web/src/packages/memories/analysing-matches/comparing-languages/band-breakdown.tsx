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

import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { MeterSwatch } from "@/components/ui/meter";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Text } from "@/components/ui/typography";
import { formatLocaleDisplayName } from "@/lib/i18n/locale-display-names.messages";
import type { MatchBucket } from "@/packages/reports/measuring-work/match-bands";
import {
  formatCount,
  formatShare,
  joinSentences,
} from "@/packages/reports/showing-figures/report-format";

import {
  bandWork,
  listedBands,
  summariseMatchAnalysis,
  wordShare,
  type FileMatchAnalysis,
} from "../match-analysis";
import { matchAnalysisMessages as messages } from "../match-analysis.messages";
import { WORK_TONES } from "./language-row";

const BANDS: Record<MatchBucket, { label: MessageDescriptor; work: MessageDescriptor }> = {
  "101": { label: messages.band101, work: messages.work101 },
  "100": { label: messages.band100, work: messages.work100 },
  "95-99": { label: messages.band95, work: messages.work95 },
  "85-94": { label: messages.band85, work: messages.work85 },
  "75-84": { label: messages.band75, work: messages.work75 },
  "50-74": { label: messages.band50, work: messages.work50 },
  repetition: { label: messages.bandRepetition, work: messages.workRepetition },
  new: { label: messages.bandNew, work: messages.workNew },
  unavailable: { label: messages.bandUnavailable, work: messages.workUnavailable },
};

function BandName({ bucket }: { bucket: MatchBucket }) {
  const work = bandWork(bucket);
  return (
    <Row alignY="center" spacing="1u">
      <MeterSwatch tone={work === "new" ? "neutral" : WORK_TONES[work]} />
      <FormattedMessage {...BANDS[bucket].label} />
    </Row>
  );
}

/** One language's words and segments by match band, and what is left to do in a sentence. */
export function BandBreakdown({ analysis }: { analysis: FileMatchAnalysis }) {
  const intl = useIntl();
  const language = formatLocaleDisplayName(intl, analysis.targetLocale);
  const { reused, repeated, remaining } = summariseMatchAnalysis(analysis);
  return (
    <Rows spacing="2u">
      <Text size="small">
        {joinSentences([
          intl.formatMessage(reused > 0 ? messages.summary : messages.noMatches, {
            language,
            reused,
          }),
          repeated > 0 ? intl.formatMessage(messages.repeated, { count: repeated }) : null,
          remaining > 0 ? intl.formatMessage(messages.remaining, { count: remaining }) : null,
        ])}
      </Text>
      <Table
        stickyFirstColumn
        frame="outline"
        minWidth="large"
        aria-label={intl.formatMessage(messages.breakdownTitle, { language })}
      >
        <TableHeader>
          <TableRow>
            <TableHead>
              <FormattedMessage {...messages.band} />
            </TableHead>
            <TableHead>
              <FormattedMessage {...messages.work} />
            </TableHead>
            <TableHead numeric>
              <FormattedMessage {...messages.segments} />
            </TableHead>
            <TableHead numeric>
              <FormattedMessage {...messages.words} />
            </TableHead>
            <TableHead numeric>
              <FormattedMessage {...messages.share} />
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {listedBands(analysis.bands).map(({ bucket, segments, words }) => (
            <TableRow key={bucket}>
              <TableCell>
                <BandName bucket={bucket} />
              </TableCell>
              <TableCell>
                <FormattedMessage {...BANDS[bucket].work} />
              </TableCell>
              <TableCell numeric>{formatCount(intl, segments)}</TableCell>
              <TableCell numeric>{formatCount(intl, words)}</TableCell>
              <TableCell numeric>{formatShare(intl, wordShare(words, analysis.words))}</TableCell>
            </TableRow>
          ))}
          <TableRow weight="medium">
            <TableCell colSpan={2}>
              <FormattedMessage {...messages.total} />
            </TableCell>
            <TableCell numeric>{formatCount(intl, analysis.segments)}</TableCell>
            <TableCell numeric>{formatCount(intl, analysis.words)}</TableCell>
            <TableCell numeric>
              {formatShare(intl, wordShare(analysis.words, analysis.words))}
            </TableCell>
          </TableRow>
        </TableBody>
      </Table>
    </Rows>
  );
}
