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
import type { IntlShape } from "react-intl";

import { qaOverviewMessages as messages } from "../qa-overview.messages";

/**
 * The change row of a finding count: its difference from the previous completed scan, and that
 * fewer is better.
 */
export function qaCountChange(intl: IntlShape, change: number | undefined) {
  if (change === undefined) return {};
  return {
    change:
      change === 0
        ? intl.formatMessage(messages.noChange)
        : intl.formatMessage(messages.changeSincePrevious, {
            change: intl.formatNumber(change, { signDisplay: "always" }),
          }),
    trend: change > 0 ? ("up" as const) : change < 0 ? ("down" as const) : ("flat" as const),
    goodWhen: "down" as const,
  };
}
