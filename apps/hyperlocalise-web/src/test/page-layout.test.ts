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
import { afterEach, describe, expect, it, vi } from "vitest";

import { findPageLayoutProblems, findSolidButtons, findView } from "../../.storybook/page-layout";

const solid = (content: string, attributes = "") =>
  `<button data-slot="button" class="bg-primary-solid" ${attributes}>${content}</button>`;

function render(html: string) {
  document.body.innerHTML = html;
  return document.body;
}

afterEach(() => {
  document.body.innerHTML = "";
  vi.restoreAllMocks();
});

describe("findView", () => {
  it("finds the dialog on top, or the page when none is open", () => {
    expect(
      findView(render("<div role='dialog'></div><div role='alertdialog' id='top'></div>")).id,
    ).toBe("top");
    expect(findView(render("<main></main>"))).toBe(document.body);
  });
});

describe("findSolidButtons", () => {
  it("finds the buttons with words that people can press", () => {
    const view = render(
      [
        solid("Save"),
        solid("Release", "disabled"),
        solid("<svg></svg>", 'aria-label="Play"'),
        `<div aria-hidden="true">${solid("Drawn")}</div>`,
        `<button data-slot="button">Cancel</button>`,
      ].join(""),
    );
    expect(findSolidButtons(view)).toEqual(["Save"]);
  });
});

describe("findPageLayoutProblems", () => {
  it("accepts one solid button and whole lines", () => {
    expect(findPageLayoutProblems(["Save"], [])).toEqual([]);
  });

  it("names the buttons and the text", () => {
    const problems = findPageLayoutProblems(["Save", "Test workflow"], ["Glyphs"]);
    expect(problems[0]).toContain('this one has 2: "Save", "Test workflow"');
    expect(problems[1]).toContain('"Glyphs"');
  });
});
