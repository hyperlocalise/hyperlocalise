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
import { useIntl } from "react-intl";

import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";
import { Box } from "@/components/ui/layout/box";
import { DueDate } from "@/components/ui/due-date";
import { Skeleton } from "@/components/ui/skeleton";
import { formatRelativeTimestamp } from "@/lib/time-zone/format-timestamp";
import { Meter, MeterSwatch, type MeterTone } from "@/components/ui/meter";
import { percentDone } from "@/lib/primitives/percent-done";

import type { OverviewProgressState } from "../overview-mode";
import { overviewStateMessages as messages } from "../overview-state.messages";

function LegendItem({ tone, children }: { tone: MeterTone; children: string }) {
  return (
    <Box tagName="span" display="inline-flex" alignY="center" spacing="1u">
      <MeterSwatch tone={tone} />
      {children}
    </Box>
  );
}

/**
 * How far a project's translations are, with its languages and what comes next. A value that is not
 * available is left out rather than shown as zero.
 */
export function OverviewProjectProgress({
  state,
  nextDueAt,
  deliveryFailed,
  showAwaitingLanguages,
  now,
}: {
  state: OverviewProgressState;
  nextDueAt: string | null;
  deliveryFailed: boolean;
  showAwaitingLanguages: boolean;
  now: number;
}) {
  const intl = useIntl();

  if (state.status === "loading") {
    return (
      <Box display="flex" flexDirection="column" spacing="1u" paddingTop="0.5u" aria-hidden>
        <Skeleton shape="round" height={1.25} width="full" />
        <Skeleton shape="tile" height={4} width="1/2" />
      </Box>
    );
  }

  const progress = state.status === "ready" ? state.progress : null;
  let due: string | null = null;
  let next: string[] = [];
  if (deliveryFailed) {
    next = [intl.formatMessage(messages.syncBlocked)];
  } else if (progress && showAwaitingLanguages && progress.awaitingLanguageCount > 0) {
    next = [
      intl.formatMessage(messages.languagesAwaiting, { count: progress.awaitingLanguageCount }),
    ];
  } else {
    if (progress) {
      next.push(intl.formatMessage(messages.languageCount, { count: progress.locales.length }));
    }
    if (nextDueAt) {
      due = nextDueAt;
    } else if (progress?.isComplete && progress.lastActivityAt) {
      next.push(
        intl.formatMessage(messages.updatedAgo, {
          time: formatRelativeTimestamp(progress.lastActivityAt, intl, now, { inSentence: true }),
        }),
      );
    }
  }
  if (!progress && next.length === 0 && !due) return null;

  return (
    <Box display="flex" flexDirection="column" spacing="1u" paddingTop="0.5u">
      {progress ? (
        <Meter
          label={intl.formatMessage(messages.progressLabel, {
            reviewed: percentDone(progress.approvedPercent),
            awaiting: percentDone(progress.awaitingPercent),
            untranslated: percentDone(progress.untranslatedPercent),
          })}
          segments={[
            { value: progress.approvedPercent, tone: "positive" },
            { value: progress.awaitingPercent, tone: "primary" },
          ]}
        />
      ) : null}
      <Row
        spacing="2u"
        spacingY="0.5u"
        width="auto"
        wrap="wrap"
        constrainChildren={false}
        alignX="spaceBetween"
        alignY="center"
        textSize="xsmall"
        textTone="subtle"
        textNumeric="tabular"
      >
        {progress ? (
          <Row
            tagName="span"
            spacing="2u"
            spacingY="0.5u"
            alignY="center"
            wrap="wrap"
            constrainChildren={false}
            width="auto"
          >
            <LegendItem tone="positive">
              {intl.formatMessage(messages.reviewedPercent, {
                percent: percentDone(progress.approvedPercent),
              })}
            </LegendItem>
            {progress.awaitingPercent > 0 ? (
              <LegendItem tone="primary">
                {intl.formatMessage(messages.awaitingPercent, {
                  percent: percentDone(progress.awaitingPercent),
                })}
              </LegendItem>
            ) : null}
            {progress.untranslatedPercent > 0 ? (
              <LegendItem tone="neutral">
                {intl.formatMessage(messages.untranslatedPercent, {
                  percent: percentDone(progress.untranslatedPercent),
                })}
              </LegendItem>
            ) : null}
          </Row>
        ) : null}
        <Text tagName="span" size="inherit">
          {next.join(" · ")}
          {due && next.length > 0 ? " · " : null}
          {due ? <DueDate value={due} now={now} /> : null}
        </Text>
      </Row>
    </Box>
  );
}
