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
import { useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { ChartEmpty } from "@/components/ui/chart-state";
import type { ReportsUrlState } from "@/packages/reports/filtering-reports/reports-url-state";
import { DEFAULT_REPORT_DAYS } from "@/packages/reports/measuring-work/report-period";

import { emptyDatesChartMessages as messages } from "./empty-dates-chart.messages";

/** In the place of a report's chart when the chosen dates have nothing to draw. */
export function EmptyDatesChart({
  title,
  range,
  onChange,
}: {
  /** What these dates have none of: "No words finished in these dates". */
  title: string;
  range: ReportsUrlState["range"];
  onChange: (change: Partial<ReportsUrlState>) => void;
}) {
  const intl = useIntl();
  return (
    <ChartEmpty
      title={title}
      action={
        range === "28" ? undefined : (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onChange({ range: "28" })}
          >
            {intl.formatMessage(messages.showLastDays, { days: DEFAULT_REPORT_DAYS })}
          </Button>
        )
      }
    />
  );
}
