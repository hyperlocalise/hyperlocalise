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

import { calendarDaysUntil, formatNextDelivery, overviewProjectDueAt } from "./overview-format";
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

  it("names the delivery day in that zone", () => {
    expect(formatNextDelivery(due, now, utc)).toBe(
      utc.formatMessage(messages.nextDeliveryTomorrow),
    );
    expect(formatNextDelivery(due, now, tokyo)).toBe(
      tokyo.formatMessage(messages.nextDeliveryToday),
    );
  });
});

describe("overviewProjectDueAt", () => {
  const past = "2031-01-04T00:00:00Z";
  const soon = "2031-01-07T00:00:00Z";
  const later = "2031-01-09T00:00:00Z";

  it("shows the soonest of the project's date and its jobs' dates", () => {
    expect(overviewProjectDueAt({ dueAt: later, nextDueAt: soon, openCount: 1 }, now)).toBe(soon);
    expect(overviewProjectDueAt({ dueAt: soon, nextDueAt: later, openCount: 1 }, now)).toBe(soon);
    expect(overviewProjectDueAt({ dueAt: later, nextDueAt: null, openCount: 0 }, now)).toBe(later);
    expect(overviewProjectDueAt({ dueAt: null, nextDueAt: later, openCount: 1 }, now)).toBe(later);
  });

  it("shows a date that has passed only while jobs are open", () => {
    expect(overviewProjectDueAt({ dueAt: past, nextDueAt: soon, openCount: 1 }, now)).toBe(past);
    expect(overviewProjectDueAt({ dueAt: past, nextDueAt: null, openCount: 0 }, now)).toBeNull();
  });
});
