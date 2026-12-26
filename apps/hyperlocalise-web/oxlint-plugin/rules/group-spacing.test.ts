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

const groups = (outside: string, inside: string, content = "<Text>{a}</Text>") =>
  `const a = <Rows spacing="${outside}"><Rows spacing="${inside}">${content}</Rows><Text>{b}</Text></Rows>;`;

describe("hyperlocalise/group-spacing", () => {
  it("allows twice the space around a group", () => {
    expect(lint("group-spacing", groups("2u", "1u"))).toEqual([]);
    expect(lint("group-spacing", groups("4u", "0.5u"))).toEqual([]);
  });

  it("reports less than that", () => {
    expect(lint("group-spacing", groups("1.5u", "1u"))).toHaveLength(1);
    expect(lint("group-spacing", groups("1u", "1u"))).toHaveLength(1);
  });

  it("finds a group that only shows sometimes", () => {
    expect(
      lint(
        "group-spacing",
        `const a = <Rows spacing="1u">{open ? <Rows spacing="1u"><Text>{a}</Text></Rows> : null}</Rows>;`,
      ),
    ).toHaveLength(1);
  });

  it("leaves loading placeholders and stacks without a gap alone", () => {
    expect(lint("group-spacing", groups("1u", "1u", "<Skeleton /><Skeleton />"))).toEqual([]);
    expect(
      lint("group-spacing", `const a = <Rows><Rows spacing="1u"><Text>{a}</Text></Rows></Rows>;`),
    ).toEqual([]);
  });
});
