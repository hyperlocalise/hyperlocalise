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
import type { ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Meter } from "@/components/ui/meter";
import { NoValue, ValueLoadError } from "@/components/ui/no-value";
import { Skeleton } from "@/components/ui/skeleton";
import { Text } from "@/components/ui/typography";
import { formatPercentDone, percentDone, percentOf } from "@/lib/primitives/percent-done";

import type { JobNumberColumn } from "../job-number-columns";
import type { JobNumbers, TrackedJob } from "../tracked-job";
import { jobNumbersMessages as messages } from "./job-numbers.messages";

function JobNumber({
  job,
  children,
}: {
  job: TrackedJob;
  children: (numbers: JobNumbers) => ReactNode;
}) {
  const { numbers } = job;
  if (numbers === "loading") return <Skeleton shape="tile" height={4} width="1/2" />;
  if (numbers === "failed") return <ValueLoadError />;
  if (!numbers) return <NoValue />;
  return (
    <Text tagName="span" size="small" numeric="tabular">
      {children(numbers)}
    </Text>
  );
}

/** How many source words a job has. */
export function JobWords({ job }: { job: TrackedJob }) {
  const intl = useIntl();
  return <JobNumber job={job}>{({ words }) => intl.formatNumber(words)}</JobNumber>;
}

/** How many comments on a job are not resolved. */
export function JobOpenComments({ job }: { job: TrackedJob }) {
  const intl = useIntl();
  return <JobNumber job={job}>{({ openComments }) => intl.formatNumber(openComments)}</JobNumber>;
}

/** How much of a job is translated, with the approved part of it in green. */
export function JobProgress({ job }: { job: TrackedJob }) {
  const intl = useIntl();
  return (
    <JobNumber job={job}>
      {({ strings, translatedStrings, approvedStrings }) => {
        if (strings === 0) return <NoValue />;
        const translated = percentOf(translatedStrings, strings);
        // A string can be approved without a translation, such as one that stays as it is.
        const approved = Math.min(translated, percentOf(approvedStrings, strings));
        return (
          <Row spacing="1u" alignY="center" constrainChildren={false}>
            <Text tagName="span" size="inherit" aria-hidden>
              {formatPercentDone(intl, translated)}
            </Text>
            <Box flexSize="fill">
              <Meter
                size="small"
                label={intl.formatMessage(messages.progress, {
                  translated: percentDone(translated),
                  approved: percentDone(approved),
                })}
                segments={[
                  { value: approved, tone: "positive" },
                  { value: translated - approved, tone: "primary" },
                ]}
              />
            </Box>
          </Row>
        );
      }}
    </JobNumber>
  );
}

/** The numbers as words under a job's name on a phone, which has no room for columns. */
export function JobNumberFacts({
  job,
  columns,
}: {
  job: TrackedJob;
  /** The ones that are turned on. */
  columns: readonly JobNumberColumn[];
}) {
  const { numbers } = job;
  if (!numbers || typeof numbers === "string") return null;
  return (
    <>
      {columns.includes("progress") && numbers.strings > 0 ? (
        <Text tagName="span" size="inherit">
          <FormattedMessage
            {...messages.translated}
            values={{
              percent: percentDone(percentOf(numbers.translatedStrings, numbers.strings)),
            }}
          />
        </Text>
      ) : null}
      {columns.includes("words") ? (
        <Text tagName="span" size="inherit">
          <FormattedMessage {...messages.words} values={{ count: numbers.words }} />
        </Text>
      ) : null}
      {columns.includes("comments") && numbers.openComments > 0 ? (
        <Text tagName="span" size="inherit">
          <FormattedMessage {...messages.openComments} values={{ count: numbers.openComments }} />
        </Text>
      ) : null}
    </>
  );
}
