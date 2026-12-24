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

import { screen } from "@testing-library/react";
import { describe, expect, it } from "vite-plus/test";

import { renderWithContentEditorProviders } from "@/components/content-editor/shared/content-editor-test-utils";

import {
  SegmentStatusMark,
  SegmentStatusBadge,
  shouldShowSegmentStatusBadge,
} from "./content-editor-segment-status";

describe("SegmentStatusMark", () => {
  it("shows a string that needs review in amber, and says so", () => {
    renderWithContentEditorProviders(<SegmentStatusMark status="needs_review" />);

    expect(screen.getByRole("img", { name: /Needs review/i })).toHaveClass("text-warning");
  });
});

describe("shouldShowSegmentStatusBadge", () => {
  it("hides the Untranslated status when the string is hidden", () => {
    expect(shouldShowSegmentStatusBadge("pending", true)).toBe(false);
    expect(shouldShowSegmentStatusBadge("pending", false)).toBe(true);
    expect(shouldShowSegmentStatusBadge("needs_review", true)).toBe(true);
  });
});

describe("SegmentStatusBadge", () => {
  it.each([
    ["needs_review", "Needs review", "waiting"],
    ["reviewed", "Approved", "done"],
    ["pending", "Untranslated", "queued"],
    ["skipped", "Skipped", "stopped"],
  ] as const)("shows %s as a badge with its icon", (status, name, kind) => {
    renderWithContentEditorProviders(<SegmentStatusBadge status={status} />);

    const badge = screen.getByText(name);
    expect(badge).toHaveAttribute("data-status", kind);
    expect(badge.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
  });
});
