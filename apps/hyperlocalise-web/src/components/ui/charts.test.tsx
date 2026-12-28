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
// @vitest-environment happy-dom
import "@testing-library/jest-dom/vitest";

import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { IntlProvider } from "react-intl";
import { afterEach, describe, expect, it } from "vite-plus/test";

import { BarChart } from "./bar-chart";
import { chartScale, visibleLabels, wholeShares } from "./chart-scale";
import { LineChart } from "./line-chart";

afterEach(cleanup);

describe("chartScale", () => {
  it.each([
    [7, [0, 2, 4, 6, 8]],
    [1, [0, 1]],
    [100, [0, 20, 40, 60, 80, 100]],
    [13_300, [0, 5_000, 10_000, 15_000]],
    [1_234_567, [0, 500_000, 1_000_000, 1_500_000]],
  ])("ends on a round number above %s", (highest, ticks) => {
    expect(chartScale(highest)).toEqual({ max: ticks.at(-1), ticks });
  });

  it("has whole numbers only for things that are counted", () => {
    expect(chartScale(2).ticks).toEqual([0, 1, 2]);
    expect(chartScale(0.3, false).ticks).toEqual([0, 0.05, 0.1, 0.15, 0.2, 0.25, 0.3]);
  });

  it("stays drawable with nothing to show", () => {
    expect(chartScale(0)).toEqual({ max: 1, ticks: [0, 1] });
  });

  it("has two to seven lines and room for the highest value, at any size", () => {
    for (let highest = 0.0013; highest < 1e9; highest *= 1.37) {
      const { max, ticks } = chartScale(highest, false);
      expect(max).toBeGreaterThanOrEqual(highest);
      expect(ticks.length).toBeGreaterThanOrEqual(2);
      expect(ticks.length).toBeLessThanOrEqual(7);
    }
  });
});

describe("wholeShares", () => {
  it("adds up to 100", () => {
    expect(wholeShares([1, 1, 1])).toEqual([34, 33, 33]);
    expect(wholeShares([0, 0])).toEqual([0, 0]);
  });
});

describe("visibleLabels", () => {
  const labels = Array.from({ length: 90 }, (_, index) => `Dec ${index}`);

  it("leaves labels out evenly when they don't fit, and keeps the newest", () => {
    const shown = [...visibleLabels(labels, 600)];
    expect(shown.at(-1)).toBe(89);
    expect(shown.length).toBeGreaterThan(3);
    expect(shown.length).toBeLessThan(15);
    expect(visibleLabels(labels.slice(0, 5), 600).size).toBe(5);
  });
});

describe("BarChart", () => {
  const chart = (
    <IntlProvider locale="en" messages={{}}>
      <BarChart
        label="Words finished"
        series={[
          { key: "ai", label: "AI", color: "purple" },
          { key: "person", label: "Person", color: "blue" },
        ]}
        rows={[
          { label: "Dec 1", values: [900, 300] },
          { label: "Dec 2", title: "Tuesday", values: [0, 0], partial: "So far" },
        ]}
      />
    </IntlProvider>
  );

  it("says each series' total and share", () => {
    render(chart);
    const [ai, person] = within(screen.getByRole("list")).getAllByRole("listitem");
    expect(ai).toHaveTextContent("AI90075%");
    expect(person).toHaveTextContent("Person30025%");
  });

  it("reads one bar at a time, with a total", () => {
    const { container } = render(chart);
    const reader = screen.getByRole("slider", { name: "Words finished" });
    expect(reader).toHaveAttribute("aria-valuetext", "Tuesday: AI 0, Person 0, So far");
    fireEvent.focus(reader);
    fireEvent.keyDown(reader, { key: "ArrowLeft" });
    expect(reader).toHaveAttribute("aria-valuetext", "Dec 1: AI 900, Person 300");
    // The top of the bar is the first line.
    expect(container.querySelector("[data-slot=chart-readout]")).toHaveTextContent(
      "Dec 1Person300AI900Total1,200",
    );
  });

  it("draws no part for 0, and stripes a bar that isn't complete", () => {
    const { container } = render(chart);
    const [first, second] = container.querySelectorAll("[data-slot=chart-bar]");
    expect(first!.children).toHaveLength(2);
    expect(second!.children).toHaveLength(0);
    expect(second).toHaveAttribute("data-striped");
  });
});

describe("LineChart", () => {
  it("says that a number is an estimate", () => {
    render(
      <IntlProvider locale="en" messages={{}}>
        <LineChart
          label="Monthly searches"
          name="Searches"
          estimated
          points={[
            { label: "Nov", value: 8100 },
            { label: "Dec", title: "December 2026", value: 9900 },
          ]}
        />
      </IntlProvider>,
    );
    expect(screen.getByRole("slider", { name: "Monthly searches" })).toHaveAttribute(
      "aria-valuetext",
      "December 2026: about 9,900",
    );
  });
});
