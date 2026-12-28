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

import { Button } from "@/components/ui/button";
import { Language } from "@/components/ui/language";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { ListItem } from "@/components/ui/list";
import { Meter, MeterSwatch, type MeterTone } from "@/components/ui/meter";
import { StatusBadge } from "@/components/ui/status-badge";
import { Text } from "@/components/ui/typography";
import { formatShare } from "@/packages/reports/showing-figures/report-format";

import {
  summariseMatchAnalysis,
  type AnalysisFailure,
  type BandWork,
  type FileMatchAnalysis,
  type LanguageAnalysis,
} from "../match-analysis";
import { matchAnalysisMessages as messages } from "../match-analysis.messages";

/** The colour of each kind of work, in the bars and beside the bands. New text stays empty. */
export const WORK_TONES: Record<Exclude<BandWork, "new">, MeterTone> = {
  reused: "positive",
  edited: "warning",
  repeated: "primary",
};

const FAILURES = {
  unavailable: messages.unavailable,
  unsupported: messages.unsupported,
  other: messages.failed,
} satisfies Record<AnalysisFailure, MessageDescriptor>;

const LEGEND = [
  { tone: WORK_TONES.reused, label: messages.legendReused },
  { tone: WORK_TONES.edited, label: messages.legendEdit },
  { tone: WORK_TONES.repeated, label: messages.legendRepeated },
];

/** What the colours of the bars mean. */
export function WorkLegend() {
  return (
    <Row spacing="2u" alignY="center" wrap="wrap">
      {LEGEND.map(({ tone, label }) => (
        <Text key={tone} tagName="span" size="xsmall" tone="subtle">
          <MeterSwatch tone={tone} /> <FormattedMessage {...label} />
        </Text>
      ))}
      <Text tagName="span" size="xsmall" tone="subtle">
        <FormattedMessage {...messages.legendNew} />
      </Text>
    </Row>
  );
}

function ReusedWords({ analysis }: { analysis: FileMatchAnalysis }) {
  const intl = useIntl();
  return (
    <Text tagName="span" size="small" numeric="tabular">
      <FormattedMessage
        {...messages.reusedOf}
        values={{
          share: formatShare(intl, summariseMatchAnalysis(analysis).reusedShare),
          words: analysis.words,
        }}
      />
    </Text>
  );
}

function WorkMeter({ analysis }: { analysis: FileMatchAnalysis }) {
  const { reused, edited, repeated } = summariseMatchAnalysis(analysis);
  // The line above and the table below say the numbers.
  return (
    <Meter
      max={analysis.words}
      segments={[
        { value: reused, tone: WORK_TONES.reused },
        { value: edited, tone: WORK_TONES.edited },
        { value: repeated, tone: WORK_TONES.repeated },
      ]}
    />
  );
}

/** One language: how much of the file memory fills, how far comparing it is, or why it failed. */
export function LanguageRow({
  language,
  onRetry,
}: {
  language: LanguageAnalysis;
  onRetry: (locale: string) => void;
}) {
  const { locale, status } = language;
  return (
    <ListItem>
      <Rows spacing="1u">
        <Row alignX="spaceBetween" alignY="center" spacing="2u" wrap="wrap">
          <Text tagName="span" size="small" weight="medium">
            <Language locale={locale} />
          </Text>
          {status === "done" ? <ReusedWords analysis={language.analysis} /> : null}
          {status === "waiting" ? (
            <StatusBadge status="queued">
              <FormattedMessage {...messages.waiting} />
            </StatusBadge>
          ) : null}
          {status === "running" ? (
            <StatusBadge status="running">
              <FormattedMessage {...messages.analysing} />
            </StatusBadge>
          ) : null}
          {status === "failed" ? (
            <StatusBadge status="failed">
              <FormattedMessage {...messages.couldNotCompare} />
            </StatusBadge>
          ) : null}
        </Row>
        {status === "done" ? <WorkMeter analysis={language.analysis} /> : null}
        {status === "failed" ? (
          <Row alignX="spaceBetween" alignY="center" spacing="2u" wrap="wrap">
            <Text size="small">
              <FormattedMessage {...FAILURES[language.failure]} />
            </Text>
            {language.failure === "unsupported" ? null : (
              <Button type="button" variant="outline" size="sm" onClick={() => onRetry(locale)}>
                <FormattedMessage {...messages.retry} />
              </Button>
            )}
          </Row>
        ) : null}
      </Rows>
    </ListItem>
  );
}
