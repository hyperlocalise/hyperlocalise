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

import { fireEvent, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vite-plus/test";

import { renderWithIntl } from "@/packages/render-with-intl";

import { ContentEditorSegmentCheckbox } from "./string-checkbox";

describe("ContentEditorSegmentCheckbox", () => {
  it("takes focus when clicked, as browsers that do not focus checkboxes on click need", () => {
    const onCheckedChange = vi.fn();
    renderWithIntl(
      <ContentEditorSegmentCheckbox
        segmentId="seg-01"
        segmentKey="home.title"
        checkedSegmentIds={new Set()}
        onCheckedChange={onCheckedChange}
      />,
    );
    const checkbox = screen.getByRole("checkbox", { name: "Select home.title" });

    // A plain click event, unlike user-event, does not move focus.
    fireEvent.click(checkbox);

    expect(checkbox).toHaveFocus();
    expect(onCheckedChange).toHaveBeenCalledWith(true, false);
  });

  it("says when the box was Shift-clicked, without selecting the page's text", () => {
    const onCheckedChange = vi.fn();
    renderWithIntl(
      <ContentEditorSegmentCheckbox
        segmentId="seg-01"
        segmentKey="home.title"
        checkedSegmentIds={new Set()}
        onCheckedChange={onCheckedChange}
      />,
    );
    const checkbox = screen.getByRole("checkbox", { name: "Select home.title" });

    expect(fireEvent.mouseDown(checkbox, { shiftKey: true })).toBe(false);
    fireEvent.click(checkbox, { shiftKey: true });

    expect(onCheckedChange).toHaveBeenCalledWith(true, true);
  });
});
