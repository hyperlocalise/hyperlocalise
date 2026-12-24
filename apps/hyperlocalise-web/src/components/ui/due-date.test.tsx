// @vitest-environment happy-dom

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
import { cleanup, render } from "@testing-library/react";
import { IntlProvider } from "react-intl";
import { afterEach, describe, expect, it } from "vite-plus/test";

import { DueDate, type DueDateProps } from "./due-date";

const NOW = Date.parse("2026-06-10T12:00:00Z");

function show(props: DueDateProps, timeZone = "UTC") {
  const { container } = render(
    <IntlProvider locale="en" timeZone={timeZone} messages={{}}>
      <DueDate now={NOW} {...props} />
    </IntlProvider>,
  );
  const date = container.querySelector<HTMLElement>("[data-slot=due-date]");
  return {
    text: container.textContent?.replace(/\s+/g, " "),
    urgency: date?.dataset.urgency,
  };
}

afterEach(cleanup);

describe("DueDate", () => {
  it.each([
    ["2026-06-10T11:59:00Z", "Overdue, Jun 10", "overdue"],
    ["2025-12-20T12:00:00Z", "Overdue, Dec 20, 2025", "overdue"],
    ["2026-06-10T17:00:00Z", "Today, 5:00 PM", "soon"],
    ["2026-06-10T23:59:59Z", "Today", "soon"],
    ["2026-06-11T12:00:00Z", "Tomorrow, 12:00 PM", "soon"],
    ["2026-06-11T23:59:59Z", "Tomorrow", "upcoming"],
    ["2026-06-18T12:00:00Z", "Jun 18", "upcoming"],
    ["2027-01-02T12:00:00Z", "Jan 2, 2027", "upcoming"],
  ])("shows %s as %s", (value, text, urgency) => {
    expect(show({ value })).toEqual({ text, urgency });
  });

  it("names the day in the reader's time zone", () => {
    expect(show({ value: "2026-06-10T17:00:00Z" }, "Asia/Tokyo").text).toBe("Tomorrow, 2:00 AM");
    expect(show({ value: "2026-06-10T14:59:59Z" }, "Asia/Tokyo").text).toBe("Today");
  });

  it("does not warn about closed work", () => {
    expect(show({ value: "2026-06-07T12:00:00Z", closed: true })).toEqual({
      text: "Jun 7",
      urgency: "upcoming",
    });
  });

  it.each([null, undefined, "", "not a date"])("shows the fallback for %s", (value) => {
    expect(show({ value, fallback: "No due date" }).text).toBe("No due date");
  });
});
