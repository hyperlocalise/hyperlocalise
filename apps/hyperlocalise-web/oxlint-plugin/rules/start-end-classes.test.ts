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
import { describe, expect, it } from "vite-plus/test";

import { lint } from "../test/lint.ts";

const rule = "start-end-classes";

describe("hyperlocalise/start-end-classes", () => {
  it.each([
    ["ml-2", "ms-2"],
    ["-mr-1.5", "-me-1.5"],
    ["sm:pl-[12px]", "ps-[12px]"],
    ["pr-(--gap)", "pe-(--gap)"],
    ["scroll-pl-4", "scroll-ps-4"],
    ["left-0", "start-0"],
    ["-right-10", "-end-10"],
    ["hover:right-[5%]!", "end-[5%]"],
    ["rounded-l-md", "rounded-s-md"],
    ["rounded-tr", "rounded-se"],
    ["border-l", "border-s"],
    ["border-r-border", "border-e-border"],
    ["text-left", "text-start"],
    ["float-right", "float-end"],
  ])("reports %s and names %s", (classes, better) => {
    const problems = lint(rule, `const a = "flex ${classes}";`);
    expect(problems).toHaveLength(1);
    expect(JSON.stringify(problems)).toContain(`Use ${better}.`);
  });

  it.each([
    "ms-2 pe-4 start-0 text-start border-s rounded-e-md",
    "left-1/2 -translate-x-1/2",
    "origin-left rtl:origin-right",
    "ltr:left-0 rtl:right-0",
    "data-[side=right]:border-l",
    "right-click the row",
    "text-lg border-red-500 rounded-lg pl",
  ])("allows %s", (classes) => {
    expect(lint(rule, `const a = "flex ${classes}";`)).toEqual([]);
  });

  it("reads template strings", () => {
    expect(lint(rule, "const a = `flex ${b} ml-2`;")).toHaveLength(1);
  });
});
