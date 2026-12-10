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

import { fireEvent, render } from "@testing-library/react";
import { useRef } from "react";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import {
  isWithinDragThreshold,
  useContentEditorDragThreshold,
} from "./use-content-editor-drag-threshold";

function Harness() {
  const ref = useRef<HTMLDivElement>(null);
  useContentEditorDragThreshold(ref);
  return (
    <div ref={ref}>
      <div data-tab="" data-testid="tab" />
      <div data-testid="content" />
    </div>
  );
}

const pointer = (x: number, y = 0) => ({
  pointerId: 1,
  isPrimary: true,
  button: 0,
  clientX: x,
  clientY: y,
});

describe("useContentEditorDragThreshold", () => {
  const seen = vi.fn();
  afterEach(() => {
    document.removeEventListener("pointermove", seen);
    seen.mockReset();
  });

  it("measures 6px from the press", () => {
    const press = { pointerId: 1, x: 10, y: 10 };
    expect(isWithinDragThreshold(press, 15, 10)).toBe(true);
    expect(isWithinDragThreshold(press, 14, 14)).toBe(true);
    expect(isWithinDragThreshold(press, 16, 10)).toBe(false);
  });

  it("holds moves back from the workspace until a pressed tab moves 6px", () => {
    const { getByTestId } = render(<Harness />);
    document.addEventListener("pointermove", seen);
    const tab = getByTestId("tab");

    fireEvent.pointerDown(tab, pointer(0));
    fireEvent.pointerMove(tab, pointer(5));
    expect(seen).not.toHaveBeenCalled();

    fireEvent.pointerMove(tab, pointer(6));
    expect(seen).toHaveBeenCalledTimes(1);
    // Once a drag can start, every move goes through.
    fireEvent.pointerMove(tab, pointer(1));
    expect(seen).toHaveBeenCalledTimes(2);
  });

  it("leaves moves alone after pressing anything but a tab, or after release", () => {
    const { getByTestId } = render(<Harness />);
    document.addEventListener("pointermove", seen);

    fireEvent.pointerDown(getByTestId("content"), pointer(0));
    fireEvent.pointerMove(getByTestId("content"), pointer(2));
    expect(seen).toHaveBeenCalledTimes(1);

    fireEvent.pointerDown(getByTestId("tab"), pointer(0));
    fireEvent.pointerUp(getByTestId("tab"), pointer(0));
    fireEvent.pointerMove(getByTestId("tab"), pointer(2));
    expect(seen).toHaveBeenCalledTimes(2);
  });
});
