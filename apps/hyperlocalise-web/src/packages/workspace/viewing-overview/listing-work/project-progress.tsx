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
import { Column } from "@/components/ui/layout/column";
import { useIntl } from "react-intl";

import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Meter } from "@/components/ui/meter";
import { NoValue } from "@/components/ui/no-value";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Text } from "@/components/ui/typography";
import { formatPercentDone, percentDone } from "@/lib/primitives/percent-done";

import type { OverviewProgressState } from "../overview-mode";
import { overviewStateMessages as messages } from "../overview-state.messages";

/** How much of a project is approved, and in amber what waits for review. All parts show on hover. */
export function OverviewProjectProgress({ state }: { state: OverviewProgressState }) {
  const intl = useIntl();
  if (state.status === "loading") {
    return (
      <Box aria-hidden>
        <Skeleton shape="round" height={1.25} width="full" />
      </Box>
    );
  }
  if (state.status === "unavailable") return <NoValue />;

  const { approvedPercent, awaitingPercent, untranslatedPercent } = state.progress;
  const label = intl.formatMessage(messages.progressLabel, {
    reviewed: percentDone(approvedPercent),
    awaiting: percentDone(awaitingPercent),
    untranslated: percentDone(untranslatedPercent),
  });
  return (
    <Tooltip>
      <TooltipTrigger render={<Row spacing="1u" alignY="center" width="auto" />}>
        <Column width="5rem" alignY="center">
          <Meter
            label={label}
            segments={[
              { value: approvedPercent, tone: "positive" },
              { value: awaitingPercent, tone: "warning" },
            ]}
          />
        </Column>
        <Text tagName="span" size="small" numeric="tabular">
          {formatPercentDone(intl, approvedPercent)}
        </Text>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}
