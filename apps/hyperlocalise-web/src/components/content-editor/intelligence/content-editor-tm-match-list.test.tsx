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

import { render } from "@testing-library/react";
import { describe, expect, it } from "vite-plus/test";

import { highlightTmSourceDifferences } from "./content-editor-tm-match-list";

function marks(matchSource: string, currentSource: string) {
  const { container } = render(<p>{highlightTmSourceDifferences(matchSource, currentSource)}</p>);
  return [...container.querySelectorAll("mark")].map((mark) => mark.textContent);
}

describe("highlightTmSourceDifferences", () => {
  it("marks neighbouring changed words as one span", () => {
    expect(
      marks(
        "Show how many open review tasks need approval today.",
        "Show how many translations need approval today.",
      ),
    ).toEqual(["open review tasks"]);
  });

  it("leaves a source that differs almost everywhere unmarked", () => {
    expect(
      marks("Notify me when a translation needs approval", "Dashboard card showing reviews"),
    ).toEqual([]);
  });
});
