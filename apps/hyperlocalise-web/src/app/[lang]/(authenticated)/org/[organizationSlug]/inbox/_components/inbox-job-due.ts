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

import type { InboxTone } from "./inbox-list-item-visuals";
import { inboxListMessages } from "./inbox-list.messages";

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;
/** A task due within this window is shown as due soon. */
const DUE_SOON_WINDOW_MS = DAY_MS;

export type InboxJobDue = {
  /** "Due in 3h" or "Overdue by 6h". */
  label: string;
  tone: InboxTone;
  isOverdue: boolean;
};

/** A short duration such as "45m", "6h" or "3d". */
export function formatShortDuration(ms: number, intl: IntlShape): string {
  const abs = Math.abs(ms);
  if (abs < HOUR_MS) {
    return intl.formatNumber(Math.max(1, Math.round(abs / MINUTE_MS)), {
      style: "unit",
      unit: "minute",
      unitDisplay: "narrow",
    });
  }
  if (abs < DAY_MS) {
    return intl.formatNumber(Math.round(abs / HOUR_MS), {
      style: "unit",
      unit: "hour",
      unitDisplay: "narrow",
    });
  }
  return intl.formatNumber(Math.round(abs / DAY_MS), {
    style: "unit",
    unit: "day",
    unitDisplay: "narrow",
  });
}

/** How far a task is from its due date, as a chip label and tone; null without a valid due date. */
export function getInboxJobDue(
  dueAt: string | null | undefined,
  intl: IntlShape,
  now: Date = new Date(),
): InboxJobDue | null {
  if (!dueAt) {
    return null;
  }
  const due = new Date(dueAt).getTime();
  if (Number.isNaN(due)) {
    return null;
  }
  const remaining = due - now.getTime();
  const duration = formatShortDuration(remaining, intl);
  if (remaining < 0) {
    return {
      label: intl.formatMessage(inboxListMessages.overdueBy, { duration }),
      tone: "red",
      isOverdue: true,
    };
  }
  return {
    label: intl.formatMessage(inboxListMessages.dueIn, { duration }),
    tone: remaining <= DUE_SOON_WINDOW_MS ? "amber" : "neutral",
    isOverdue: false,
  };
}
