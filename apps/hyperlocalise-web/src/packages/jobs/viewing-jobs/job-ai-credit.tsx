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
import { FormattedMessage, useIntl } from "react-intl";

import { Estimate } from "@/components/ui/estimate";

import { jobAiCreditMessages as messages } from "./job-ai-credit.messages";

const USD = { style: "currency", currency: "USD" } as const;
const SMALLEST_SHOWN_USD = 0.01;

/** What a job used of the AI credit, beside what was estimated before it ran. */
export function JobAiCredit({
  usedUsd,
  estimatedUsd,
  finished,
}: {
  usedUsd: number;
  /** Null when nothing was estimated for this job. */
  estimatedUsd: number | null;
  /** Nothing more will be charged, so the two can be compared. */
  finished: boolean;
}) {
  const intl = useIntl();
  const under = (
    <FormattedMessage
      {...messages.under}
      values={{ amount: intl.formatNumber(SMALLEST_SHOWN_USD, USD) }}
    />
  );
  const amount =
    usedUsd > 0 && usedUsd < SMALLEST_SHOWN_USD ? under : intl.formatNumber(usedUsd, USD);
  if (!finished) return <FormattedMessage {...messages.usedSoFar} values={{ amount }} />;
  if (estimatedUsd === null) return <FormattedMessage {...messages.used} values={{ amount }} />;
  return (
    <FormattedMessage
      {...messages.usedAndEstimated}
      values={{
        amount,
        estimate:
          estimatedUsd < SMALLEST_SHOWN_USD ? (
            under
          ) : (
            <Estimate value={estimatedUsd} precision="exact" format={USD} />
          ),
      }}
    />
  );
}
