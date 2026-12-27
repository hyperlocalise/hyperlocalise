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
import { FormattedMessage, useIntl, type IntlShape } from "react-intl";

import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { StatusBadge } from "@/components/ui/status-badge";
import { Text } from "@/components/ui/typography";

import type { Sample, SeverityCounts } from "./sample";
import { sampleTextMessages as messages } from "./sample-text.messages";

const WORST_FIRST = ["critical", "major", "minor", "neutral"] as const;

export const countErrors = (counts: SeverityCounts) =>
  WORST_FIRST.reduce((sum, severity) => sum + (counts[severity] ?? 0), 0);

/** "5 major and 4 minor", worst first. */
function severityList(counts: SeverityCounts, intl: IntlShape) {
  return intl.formatList(
    WORST_FIRST.filter((severity) => counts[severity]).map((severity) =>
      intl.formatMessage(messages[severity], { count: counts[severity] }),
    ),
    { type: "conjunction" },
  );
}

/**
 * Rounded down, so that a score just under the pass mark never reads as the pass mark. A pass mark
 * such as 99.75 needs both decimals, or a score that passes would read as less.
 */
export function formatSampleScore(score: number, passMark: number, intl: IntlShape) {
  const hundredths = Math.round(score * 100);
  const digits = Math.round(passMark * 100) % 10 === 0 ? 1 : 2;
  return intl.formatNumber((digits === 1 ? Math.floor(hundredths / 10) * 10 : hundredths) / 100, {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

export type SampleResult = Pick<
  Sample,
  | "score"
  | "passed"
  | "passMark"
  | "words"
  | "errors"
  | "riskyErrors"
  | "riskyStrings"
  | "riskyChecked"
  | "randomStrings"
  | "checkedStrings"
  | "stoppedEarly"
>;

/** The score, whether it passes, and what it rests on. The risky strings have a line of their own. */
export function SampleScore({ result }: { result: SampleResult }) {
  const intl = useIntl();
  const { errors, riskyErrors, words, checkedStrings } = result;
  const total = countErrors(errors);
  const riskyTotal = countErrors(riskyErrors);
  const randomWords = intl.formatMessage(messages.randomWords, { words });
  const score = formatSampleScore(result.score, result.passMark, intl);
  return (
    <Row spacing="3u" spacingY="1u" alignY="center" collapseBelow="small">
      <Row spacing="1u" alignY="end" width="auto">
        <Text tagName="span" size="xxlarge" weight="semibold" numeric="tabular" flexSize="fixed">
          {result.stoppedEarly ? intl.formatMessage(messages.atMost, { score }) : score}
        </Text>
        <Rows spacing="0">
          <StatusBadge status={result.passed ? "done" : "failed"}>
            <FormattedMessage {...(result.passed ? messages.passed : messages.failed)} />
          </StatusBadge>
          <Text size="xsmall" tone="subtle">
            <FormattedMessage {...messages.passMark} values={{ mark: result.passMark }} />
          </Text>
        </Rows>
      </Row>
      <Rows spacing="0.5u" minWidth="0">
        <Text size="small">
          {result.stoppedEarly ? (
            <FormattedMessage
              {...messages.stopped}
              values={{
                severities: severityList(errors, intl),
                total,
                checked: checkedStrings,
                strings: result.randomStrings + result.riskyStrings,
              }}
            />
          ) : total === 0 ? (
            <FormattedMessage {...messages.randomNoErrors} values={{ randomWords }} />
          ) : (
            <FormattedMessage
              {...messages.randomErrors}
              values={{ severities: severityList(errors, intl), total, randomWords }}
            />
          )}
        </Text>
        {result.riskyStrings === 0 ? null : (
          <Text size="small">
            {result.riskyChecked === 0 ? (
              <FormattedMessage {...messages.riskyNotChecked} />
            ) : riskyTotal === 0 ? (
              <FormattedMessage
                {...messages.riskyNoErrors}
                values={{ count: result.riskyChecked }}
              />
            ) : (
              <FormattedMessage
                {...messages.riskyErrors}
                values={{ severities: severityList(riskyErrors, intl), total: riskyTotal }}
              />
            )}
          </Text>
        )}
      </Rows>
    </Row>
  );
}
