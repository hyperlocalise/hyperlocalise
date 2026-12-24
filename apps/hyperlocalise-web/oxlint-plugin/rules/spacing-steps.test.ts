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

describe("hyperlocalise/spacing-steps", () => {
  it("allows the steps in DESIGN.md and other props", () => {
    expect(
      lint(
        "spacing-steps",
        `const a = <Box paddingX="4u" spacing="1.5u" padding={{ base: "2u", small: "3u" }} label="2.5u" />;`,
      ),
    ).toEqual([]);
  });

  it("reports the steps in between", () => {
    expect(
      lint("spacing-steps", `const a = <Box paddingY="1.25u" spacing="0.75u" />;`),
    ).toHaveLength(2);
  });

  it("finds them in a condition and in a value per screen size", () => {
    expect(
      lint("spacing-steps", `const a = <Rows spacing={dense ? "0.75u" : "2u"} />;`),
    ).toHaveLength(1);
    expect(
      lint("spacing-steps", `const a = <Box paddingX={{ base: "2u", small: "2.5u" }} />;`),
    ).toHaveLength(1);
  });
});
