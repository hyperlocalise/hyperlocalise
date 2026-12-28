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

const rule = "no-wide-fixed-width";

describe("hyperlocalise/no-wide-fixed-width", () => {
  it.each(["w-[380px]", "w-96", "min-w-[40rem]", "min-w-[760px] max-w-full"])(
    "reports %s",
    (classes) => {
      expect(lint(rule, `const a = "flex ${classes}";`)).toHaveLength(1);
    },
  );

  it.each([
    "w-80",
    "w-[320px]",
    "w-full sm:w-96",
    "lg:min-w-[40rem]",
    "w-[380px] max-w-full",
    "w-96 max-w-[calc(100vw-2rem)]",
    "max-w-96",
  ])("allows %s", (classes) => {
    expect(lint(rule, `const a = "flex ${classes}";`)).toEqual([]);
  });
});
