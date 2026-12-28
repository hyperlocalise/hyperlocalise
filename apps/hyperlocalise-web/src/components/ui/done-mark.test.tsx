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
import { act, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { useDoneMark, type DoneMarkState } from "./done-mark";

let done: DoneMarkState;

function Places() {
  done = useDoneMark();
  return (
    <ul>
      <li aria-label="a">{done.markAt("a")}</li>
      <li aria-label="b">{done.markAt("b")}</li>
    </ul>
  );
}

const place = (name: string) => within(screen.getByRole("listitem", { name }));

describe("useDoneMark", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("marks only the place that changed, for two seconds", () => {
    render(<Places />);
    act(() => done.show("Added", "a"));
    expect(place("a").getByText("Added")).toBeInTheDocument();
    expect(done.labelAt("b")).toBeNull();

    act(() => void vi.advanceTimersByTime(2000));
    expect(place("a").queryByText("Added")).not.toBeInTheDocument();
  });

  it("starts the two seconds again for the next action", () => {
    render(<Places />);
    act(() => done.show("Saved", "a"));
    act(() => void vi.advanceTimersByTime(1500));
    act(() => done.show("Saved", "b"));
    act(() => void vi.advanceTimersByTime(1500));
    expect(done.labelAt("a")).toBeNull();
    expect(place("b").getByText("Saved")).toBeInTheDocument();
  });

  it("tells screen readers", () => {
    render(<Places />);
    act(() => done.show("Saved", "a"));
    act(() => void vi.advanceTimersByTime(200));
    expect(screen.getByRole("status")).toHaveTextContent("Saved");
  });
});
