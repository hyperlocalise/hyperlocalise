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
import { act, render, screen } from "@testing-library/react";
import { IntlProvider } from "react-intl";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { ExactTime, RelativeTime, type RelativeTimeProps } from "./relative-time";

const NOW = Date.parse("2026-06-10T12:00:00Z");

function show(props: RelativeTimeProps) {
  return render(
    <IntlProvider locale="en" timeZone="UTC" messages={{}}>
      <RelativeTime {...props} />
    </IntlProvider>,
  );
}

afterEach(() => {
  vi.useRealTimers();
});

describe("RelativeTime", () => {
  it("is a time element with the full date on hover", async () => {
    show({ value: "2026-06-10T09:00:00Z", now: NOW });
    const time = screen.getByText("3 hours ago");
    expect(time.tagName).toBe("TIME");
    expect(time).toHaveAttribute("datetime", "2026-06-10T09:00:00.000Z");
    await userEvent.hover(time);
    const tooltip = await screen.findByRole("tooltip");
    expect(tooltip.textContent?.replace(/\s+/g, " ")).toBe("Wednesday, Jun 10, 2026, 9:00 AMUTC");
  });

  it("has a short form, which screen readers hear in full", () => {
    show({ value: "2026-06-10T09:00:00Z", format: "compact", now: NOW });
    expect(screen.getByText("3h")).toHaveAttribute("aria-hidden", "true");
    expect(screen.getByText("3 hours ago")).toHaveClass("sr-only");
  });

  it.each([null, undefined, "", "not a date"])("shows a dash for %s", (value) => {
    const { container } = show({ value, now: NOW });
    expect(container).toHaveTextContent("—");
    expect(container.querySelector("time")).toBeNull();
  });

  it("follows the clock with one timer, and stops it with the last time", () => {
    vi.useFakeTimers({ now: NOW });
    const first = show({ value: new Date(NOW) });
    const second = show({ value: new Date(NOW - 60_000) });
    // Each tooltip starts with a short timer of its own.
    act(() => {
      vi.advanceTimersByTime(0);
    });
    expect(vi.getTimerCount()).toBe(1);
    act(() => {
      vi.advanceTimersByTime(120_000);
    });
    expect(first.container).toHaveTextContent("2 minutes ago");
    expect(second.container).toHaveTextContent("3 minutes ago");
    first.unmount();
    second.unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe("ExactTime", () => {
  it("gives the full date, or the time alone", () => {
    render(
      <IntlProvider locale="en" timeZone="UTC" messages={{}}>
        <p>
          <ExactTime value="2026-06-10T09:00:04Z" />
        </p>
        <p>
          <ExactTime value="2026-06-10T09:00:04Z" show="time" seconds />
        </p>
      </IntlProvider>,
    );
    const [full, time] = screen.getAllByRole("paragraph").map((p) => p.textContent);
    expect(full?.replace(/\s+/g, " ")).toBe("Jun 10, 2026, 9:00 AM");
    expect(time?.replace(/\s+/g, " ")).toBe("9:00:04 AM");
  });
});
