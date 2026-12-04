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

import { fireEvent, render, screen } from "@testing-library/react";
import { IntlProvider } from "react-intl";
import { describe, expect, it, vi } from "vite-plus/test";

import { VisualWorkflowContextPicker } from "./visual-workflow-context-picker";

function renderPicker(onClose = vi.fn()) {
  render(
    <IntlProvider locale="en">
      {/* Stands in for the canvas pane, which stops pointer events from bubbling. */}
      <div data-testid="pane" onPointerDown={(event) => event.stopPropagation()} />
      <VisualWorkflowContextPicker
        state={{ client: { x: 10, y: 10 }, intent: {} }}
        hasTrigger={false}
        onPick={vi.fn()}
        onClose={onClose}
      />
    </IntlProvider>,
  );
  return onClose;
}

describe("VisualWorkflowContextPicker", () => {
  it("closes on a click on the canvas, even though the canvas stops propagation", () => {
    const onClose = renderPicker();

    fireEvent.pointerDown(screen.getByTestId("pane"));

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("stays open on a click inside the picker", () => {
    const onClose = renderPicker();

    fireEvent.pointerDown(screen.getByRole("dialog", { name: "Add a step" }));

    expect(onClose).not.toHaveBeenCalled();
  });
});
