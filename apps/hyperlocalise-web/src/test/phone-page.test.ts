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

import { comparePhoneProblems, readPhoneProblems } from "../../.storybook/phone-page";

const story = { title: "App/Jobs/Page", name: "Default" };

/** happy-dom has no layout, so each element says where it is: left, top, width, height. */
function render(html: string) {
  document.body.innerHTML = html;
  for (const element of document.querySelectorAll<HTMLElement>("[data-box]")) {
    const [left = 0, top = 0, width = 0, height = 0] = (element.dataset.box ?? "")
      .split(" ")
      .map(Number);
    element.getBoundingClientRect = () => new DOMRect(left, top, width, height);
    element.checkVisibility = () => true;
  }
  return document.body;
}

afterEach(() => {
  document.body.innerHTML = "";
  vi.restoreAllMocks();
});

describe("readPhoneProblems", () => {
  function onPhone(scrollWidth = 375) {
    vi.spyOn(document.documentElement, "clientWidth", "get").mockReturnValue(375);
    vi.spyOn(document.documentElement, "scrollWidth", "get").mockReturnValue(scrollWidth);
    vi.stubGlobal("innerHeight", 812);
  }

  it("finds a page that slides sideways, and a control past the edge", () => {
    onPhone(420);
    const page = render("<button data-box='360 0 60 44'>Save</button>");
    expect(readPhoneProblems(page)).toEqual({
      sideways: ["420px on a screen of 375px"],
      offScreen: ["Save"],
    });
  });

  it("finds controls that are too small, but not links that are only text", () => {
    onPhone();
    const page = render(`
      <button data-box="16 0 28 28" aria-label="Close"></button>
      <button data-box="16 0 28 44">More</button>
      <a href="/jobs" data-box="16 0 60 20">Jobs</a>
      <label><input type="checkbox" data-box="16 0 16 16" /> Done</label>
    `);
    expect(readPhoneProblems(page)).toEqual({ smallTouch: ["Close"] });
  });

  it("wants the first row in the top half, when a story names it", () => {
    onPhone();
    const page = render("<div role='row' data-box='0 420 375 60'></div>");
    expect(readPhoneProblems(page)).toEqual({});
    expect(readPhoneProblems(page, { firstRow: "[role=row]" })).toEqual({
      lowFirstRow: ["420px from the top"],
    });
  });

  it("wants the main button in view", () => {
    onPhone();
    const page = render("<button data-main-action data-box='16 900 200 44'>New</button>");
    expect(readPhoneProblems(page)).toEqual({ hiddenMainButton: ["New"] });
  });
});

describe("comparePhoneProblems", () => {
  const known = { [story.title]: { [story.name]: ["sideways" as const] } };

  it("reports what is new and leaves out what is known", () => {
    expect(comparePhoneProblems(story, { sideways: ["420px"] }, known)).toEqual([]);
    expect(comparePhoneProblems(story, { sideways: ["420px"] }, {})[0]).toContain("420px");
  });

  it("asks to take a fixed problem off the list", () => {
    expect(comparePhoneProblems(story, {}, known)[0]).toContain("sideways is fixed here");
  });
});
