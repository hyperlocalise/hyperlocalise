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

import { afterEach, describe, expect, it } from "vitest";

import { findPage, findPageTextProblems, readPageText } from "../../.storybook/page-text";

const story = { title: "App/Jobs/Page", name: "Default" };

function render(html: string) {
  document.body.innerHTML = html;
  return document.body;
}

function pageText(styles: number, titleSizes = ["24px"], isLoading = false) {
  const textStyles = Array.from({ length: styles }, (_, index) => ({
    style: `${12 + index}px/400`,
    count: 1,
    example: "Text",
  }));
  return { textStyles, titleSizes, isLoading };
}

afterEach(() => {
  document.body.innerHTML = "";
});

describe("findPage", () => {
  it("finds the main element, or the whole story when it has a title", () => {
    expect(findPage(render("<main id='page'></main>"))?.id).toBe("page");
    expect(findPage(render("<h1>Jobs</h1>"))).toBe(document.body);
  });

  it("skips a part of a page, and a heading in text that people wrote", () => {
    expect(findPage(render("<p>Jobs</p>"))).toBeNull();
    expect(findPage(render("<div class='ProseMirror'><h1>Report</h1></div>"))).toBeNull();
  });
});

describe("readPageText", () => {
  it("counts each size and weight once, also in fields", () => {
    const { textStyles, titleSizes } = readPageText(
      render(`
        <h1 style="font-size: 24px; font-weight: 600">Jobs</h1>
        <p style="font-size: 14px; font-weight: 400">One</p>
        <p style="font-size: 14px; font-weight: 400">Two</p>
        <p style="font-size: 14px; font-weight: 500">Three</p>
        <input style="font-size: 16px; font-weight: 400" placeholder="Search" />
      `),
    );
    expect(textStyles.map(({ style, count }) => [style, count])).toEqual(
      expect.arrayContaining([
        ["24px/600", 1],
        ["14px/400", 2],
        ["14px/500", 1],
        ["16px/400", 1],
      ]),
    );
    expect(textStyles).toHaveLength(4);
    expect(titleSizes).toEqual(["24px"]);
  });

  it("skips separators, pictures and hidden text, but not a hidden title", () => {
    const page = render(`
        <div id="screen-reader-only" style="position: absolute; overflow: hidden">
          <h1 style="font-size: 24px">Jobs</h1>
        </div>
        <span>·</span>
        <span data-slot="avatar-fallback">AL</span>
        <div class="ProseMirror"><h1>Report</h1></div>
      `);
    // happy-dom has no layout.
    page.querySelector("#screen-reader-only")!.getBoundingClientRect = () =>
      new DOMRect(0, 0, 1, 1);
    const { textStyles, titleSizes } = readPageText(page);
    expect(textStyles).toEqual([]);
    expect(titleSizes).toEqual(["24px"]);
  });

  it("skips drawings, but counts a page that an open dialog hides", () => {
    render(`
      <main aria-hidden="true">
        <p style="font-size: 14px; font-weight: 400">One</p>
        <div aria-hidden="true"><p style="font-size: 9px; font-weight: 400">Drawn</p></div>
      </main>
    `);
    const { textStyles } = readPageText(document.querySelector("main")!);
    expect(textStyles.map(({ style }) => style)).toEqual(["14px/400"]);
  });
});

describe("findPageTextProblems", () => {
  it("accepts six text styles and one 24px title", () => {
    expect(findPageTextProblems(story, pageText(6), {})).toEqual([]);
  });

  it("reports a seventh text style", () => {
    expect(findPageTextProblems(story, pageText(7), {})).toEqual([
      expect.stringContaining("uses 7 text styles"),
    ]);
  });

  it.each([
    [[], "none"],
    [["30px"], "30px"],
    [["24px", "24px"], "24px and 24px"],
  ])("reports the titles %j", (titles, found) => {
    expect(findPageTextProblems(story, pageText(6, titles), {})).toEqual([
      expect.stringContaining(`this one has ${found}`),
    ]);
  });

  it("waits for the title of a page that is still loading", () => {
    expect(findPageTextProblems(story, pageText(1, [], true), {})).toEqual([]);
  });

  it("accepts a known problem until it gets worse or is fixed", () => {
    const known = {
      [story.title]: { textStyles: { [story.name]: 8 }, pageTitle: [story.name] },
    };
    const problems = (styles: number, titles: string[]) =>
      findPageTextProblems(story, pageText(styles, titles), known);

    expect(problems(8, ["30px"])).toEqual([]);
    expect(problems(9, ["30px"])).toEqual([expect.stringContaining("uses 9 text styles")]);
    expect(problems(7, ["30px"])).toEqual([expect.stringContaining("Lower its number")]);
    expect(problems(6, ["24px"])).toEqual([
      expect.stringContaining("Remove its number"),
      expect.stringContaining("Remove the story"),
    ]);
  });
});
