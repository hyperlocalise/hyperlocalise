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

import { REPORT_UNITS, type ReportUnit } from "@/packages/reports/measuring-work/report-units";

import { unitLabel } from "./report-format";
import { reportFormatMessages as messages } from "./report-format.messages";
import { SegmentedSwitch } from "./segmented-switch";

/** Chooses what the figures count: words, strings or characters. */
export function UnitSwitch({
  value,
  onChange,
}: {
  value: ReportUnit;
  onChange: (unit: ReportUnit) => void;
}) {
  const intl = useIntl();
  return (
    <SegmentedSwitch
      label={intl.formatMessage(messages.unitLabel)}
      value={value}
      options={REPORT_UNITS.map((unit) => ({ value: unit, label: unitLabel(intl, unit) }))}
      onChange={onChange}
    />
  );
}
