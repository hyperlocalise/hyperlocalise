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
import { render as renderPlain, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { IntlProvider } from "react-intl";
import { describe, expect, it } from "vite-plus/test";

import { Meter } from "./meter";

const render = (ui: ReactNode) =>
  renderPlain(ui, {
    wrapper: ({ children }) => <IntlProvider locale="en">{children}</IntlProvider>,
  });

function widths(container: HTMLElement) {
  return [...container.querySelectorAll<HTMLElement>("[data-tone]")].map(
    (part) => `${part.dataset.tone} ${part.style.width}`,
  );
}

describe("Meter", () => {
  it("reads its label and its share of the maximum", () => {
    render(<Meter label="Credit used" value={30} max={120} />);
    const meter = screen.getByRole("meter", { name: "Credit used" });
    expect(meter).toHaveAttribute("aria-valuenow", "30");
    expect(meter).toHaveAttribute("aria-valuemax", "120");
    expect(meter).toHaveAttribute("aria-valuetext", "25%");
  });

  it("adds its parts up, and reads the value in words when given", () => {
    const { container } = render(
      <Meter
        label="French"
        valueLabel="8 of 10 words"
        max={10}
        segments={[
          { value: 5, tone: "positive" },
          { value: 3, tone: "primary" },
        ]}
      />,
    );
    expect(screen.getByRole("meter", { name: "French" })).toHaveAttribute("aria-valuenow", "8");
    expect(screen.getByRole("meter")).toHaveAttribute("aria-valuetext", "8 of 10 words");
    expect(widths(container)).toEqual(["positive 50%", "primary 30%"]);
  });

  it("never fills past the end, and takes an empty whole", () => {
    const { container, rerender } = render(
      <Meter
        segments={[
          { value: 80, tone: "positive" },
          { value: 40, tone: "warning" },
          { value: -5, tone: "critical" },
        ]}
      />,
    );
    expect(widths(container)).toEqual(["positive 80%", "warning 20%", "critical 0%"]);
    rerender(<Meter value={0} max={0} />);
    expect(widths(container)).toEqual(["primary 0%"]);
  });

  it("leaves a gap until everything is done", () => {
    const gap = (container: HTMLElement) => container.querySelector(".min-w-1");
    const { container, rerender } = render(<Meter label="French" value={99.99} />);
    expect(gap(container)).toBeInTheDocument();
    expect(screen.getByRole("meter")).toHaveAttribute("aria-valuetext", "99%");
    rerender(
      <Meter
        label="French"
        segments={[
          { value: 40.2, tone: "positive" },
          { value: 100 - 40.2, tone: "primary" },
        ]}
      />,
    );
    expect(gap(container)).not.toBeInTheDocument();
    expect(screen.getByRole("meter")).toHaveAttribute("aria-valuetext", "100%");
  });

  it("is hidden from screen readers without a label", () => {
    const { container } = render(<Meter value={40} />);
    expect(screen.queryByRole("meter")).not.toBeInTheDocument();
    expect(container.firstChild).toHaveAttribute("aria-hidden", "true");
  });
});
