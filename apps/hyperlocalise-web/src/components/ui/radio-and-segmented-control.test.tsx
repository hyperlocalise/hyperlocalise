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
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it, vi } from "vite-plus/test";

import { RadioGroup, RadioGroupItem, RadioGroupOption } from "./radio-group";
import { SegmentedControl, SegmentedControlItem } from "./segmented-control";

type Size = "small" | "medium" | "large";

function Radios({ onChange }: { onChange?: (value: Size) => void }) {
  const [value, setValue] = useState<Size>("small");
  return (
    <RadioGroup
      label="Size"
      value={value}
      onValueChange={(next) => {
        setValue(next);
        onChange?.(next);
      }}
    >
      <RadioGroupItem value="small" description="Fits a phone" trailing="3 left">
        Small
      </RadioGroupItem>
      <RadioGroupItem value="medium" disabled>
        Medium
      </RadioGroupItem>
      <RadioGroupItem value="large">Large</RadioGroupItem>
    </RadioGroup>
  );
}

function Segments({ onChange }: { onChange?: (value: Size) => void }) {
  const [value, setValue] = useState<Size>("small");
  return (
    <SegmentedControl
      aria-label="Size"
      value={value}
      onValueChange={(next) => {
        setValue(next);
        onChange?.(next);
      }}
    >
      <SegmentedControlItem value="small">Small</SegmentedControlItem>
      <SegmentedControlItem value="medium" disabled>
        Medium
      </SegmentedControlItem>
      <SegmentedControlItem value="large">Large</SegmentedControlItem>
    </SegmentedControl>
  );
}

describe.each([
  ["RadioGroup", Radios],
  ["SegmentedControl", Segments],
])("%s", (_name, Example) => {
  it("is one named tab stop, on the chosen option", async () => {
    const user = userEvent.setup();
    render(
      <>
        <Example />
        <button type="button">After</button>
      </>,
    );
    expect(screen.getByRole("radiogroup", { name: "Size" })).toBeInTheDocument();
    await user.tab();
    expect(screen.getByRole("radio", { name: "Small" })).toHaveFocus();
    await user.tab();
    expect(screen.getByRole("button", { name: "After" })).toHaveFocus();
  });

  it("moves the choice with the arrow keys, past disabled options", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Example onChange={onChange} />);
    await user.tab();
    await user.keyboard("{ArrowRight}");
    expect(screen.getByRole("radio", { name: "Large" })).toBeChecked();
    expect(screen.getByRole("radio", { name: "Large" })).toHaveFocus();
    expect(onChange.mock.calls).toEqual([["large"]]);
  });

  it("reports a click once, and not a click on the chosen option", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<Example onChange={onChange} />);
    await user.click(screen.getByText("Small"));
    expect(onChange).not.toHaveBeenCalled();
    await user.click(screen.getByText("Large"));
    expect(onChange.mock.calls).toEqual([["large"]]);
  });
});

describe("RadioGroupItem", () => {
  it("is named by its text and described by the rest", () => {
    render(<Radios />);
    expect(screen.getByRole("radio", { name: "Small" })).toHaveAccessibleDescription(
      "Fits a phone 3 left",
    );
  });
});

describe("styling", () => {
  it("ignores className, but keeps the look passed to a custom option", () => {
    render(
      <>
        {/* @ts-expect-error className is not a prop */}
        <RadioGroup aria-label="Colour" className="p-9">
          {/* @ts-expect-error className is not a prop */}
          <RadioGroupItem value="plain" className="p-9">
            Plain
          </RadioGroupItem>
          <RadioGroupOption
            value="red"
            aria-label="Red"
            render={<button type="button" className="p-1" />}
          />
        </RadioGroup>
        {/* @ts-expect-error className is not a prop */}
        <SegmentedControl aria-label="View" className="p-9">
          {/* @ts-expect-error className is not a prop */}
          <SegmentedControlItem value="list" className="p-9">
            List
          </SegmentedControlItem>
        </SegmentedControl>
      </>,
    );
    for (const element of [
      ...screen.getAllByRole("radiogroup"),
      screen.getByRole("radio", { name: "Plain" }),
      screen.getByRole("radio", { name: "List" }),
    ]) {
      expect(element).not.toHaveClass("p-9");
    }
    expect(screen.getByRole("radio", { name: "Red" })).toHaveClass("p-1");
  });
});
