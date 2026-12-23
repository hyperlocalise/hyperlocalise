// @vitest-environment happy-dom

import { fireEvent, render, screen, within } from "@testing-library/react";
import { IntlProvider } from "react-intl";
import { describe, expect, it } from "vite-plus/test";

import { Sparkline } from "./sparkline";
import { Stat, StatGroup, statChangeTone } from "./stat";

describe("statChangeTone", () => {
  it.each([
    ["up", "up", "positive"],
    ["down", "up", "critical"],
    ["down", "down", "positive"],
    ["up", "down", "critical"],
    ["flat", "up", "neutral"],
    ["up", undefined, "neutral"],
    [undefined, "up", "neutral"],
  ] as const)("is right for %s when %s is good", (trend, goodWhen, tone) => {
    expect(statChangeTone(trend, goodWhen)).toBe(tone);
  });
});

describe("Stat", () => {
  it("shows its label, figure, change and detail, and names the info button", () => {
    render(
      <IntlProvider locale="en" messages={{}}>
        <StatGroup>
          <Stat
            label="Words"
            value="9,320"
            change="+18%"
            detail="In 8 languages"
            hint="All words"
          />
        </StatGroup>
      </IntlProvider>,
    );
    const stat = screen.getByText("Words").closest<HTMLElement>("[data-slot=stat]")!;
    for (const text of ["9,320", "+18%", "In 8 languages", "All words"]) {
      expect(within(stat).getByText(text)).toBeInTheDocument();
    }
    expect(within(stat).getByRole("button", { name: "About Words" })).toBeInTheDocument();
  });
});

describe("Sparkline", () => {
  const labels = ["Sep 4: 1", "Sep 5: 2", "Sep 6: 3"];

  it("starts at the latest point and moves with the arrow keys", () => {
    render(<Sparkline values={[1, 2, 3]} label="Jobs by day" pointLabels={labels} />);
    const chart = screen.getByRole("slider", { name: "Jobs by day" });
    expect(chart).toHaveAttribute("aria-valuetext", "Sep 6: 3");
    expect(screen.queryByText("Sep 6: 3")).toBeNull();

    fireEvent.focus(chart);
    expect(screen.getByText("Sep 6: 3")).toBeInTheDocument();
    fireEvent.keyDown(chart, { key: "ArrowLeft" });
    expect(chart).toHaveAttribute("aria-valuetext", "Sep 5: 2");
    fireEvent.keyDown(chart, { key: "Home" });
    fireEvent.keyDown(chart, { key: "ArrowLeft" });
    expect(screen.getByText("Sep 4: 1")).toBeInTheDocument();
    fireEvent.blur(chart);
    expect(screen.queryByText("Sep 4: 1")).toBeNull();
  });

  it("is decoration without labels, and nothing with a single value", () => {
    const { container, rerender } = render(<Sparkline values={[0, 0]} />);
    expect(screen.queryByRole("slider")).toBeNull();
    expect(container.querySelector("[data-slot=sparkline]")).toHaveAttribute("aria-hidden", "true");
    expect(container.innerHTML).not.toContain("NaN");
    rerender(<Sparkline values={[1]} />);
    expect(container).toBeEmptyDOMElement();
  });
});
