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
import { createIntl } from "react-intl";
import { describe, expect, it } from "vite-plus/test";

import { calendarDaysUntil, formatDueLabel, formatNextDelivery } from "./overview-format";
import { overviewStateMessages as messages } from "./overview-state.messages";

const now = Date.parse("2031-01-05T20:00:00Z");
/** 10:00 on 6 January in Tokyo, where it is already 05:00 that day, and 01:00 in UTC. */
const due = "2031-01-06T01:00:00Z";
const intlIn = (timeZone: string) => createIntl({ locale: "en", messages: {}, timeZone });
const utc = intlIn("UTC");
const tokyo = intlIn("Asia/Tokyo");

describe("overview days", () => {
  it("counts days in the person's time zone preference", () => {
    expect(calendarDaysUntil(due, now, utc)).toBe(1);
    expect(calendarDaysUntil(due, now, tokyo)).toBe(0);
  });

  it("names the due day in that zone", () => {
    expect(formatDueLabel(due, now, utc)).toBe(utc.formatMessage(messages.dueTomorrow));
    expect(formatDueLabel(due, now, tokyo)).toBe(tokyo.formatMessage(messages.dueToday));
    expect(formatNextDelivery(due, now, utc)).toBe(
      utc.formatMessage(messages.nextDeliveryTomorrow),
    );
    expect(formatNextDelivery(due, now, tokyo)).toBe(
      tokyo.formatMessage(messages.nextDeliveryToday),
    );
  });

  it("counts days overdue in that zone", () => {
    const past = "2031-01-05T14:00:00Z";
    expect(formatDueLabel(past, now, utc)).toBe(utc.formatMessage(messages.overdue));
    expect(formatDueLabel(past, now, tokyo)).toBe(
      tokyo.formatMessage(messages.daysOverdue, { count: 1 }),
    );
  });
});
