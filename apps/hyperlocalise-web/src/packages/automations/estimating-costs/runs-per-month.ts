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
import type { AutomationSchedule } from "@/packages/automations/choosing-triggers/schedule-fields";

const DAYS = 30;

/** How often a schedule runs in a month. */
export function runsPerMonth({ cadence }: Pick<AutomationSchedule, "cadence">) {
  switch (cadence) {
    case "hourly":
      return 24 * DAYS;
    case "daily":
      return DAYS;
    case "weekly":
      return DAYS / 7;
  }
}
