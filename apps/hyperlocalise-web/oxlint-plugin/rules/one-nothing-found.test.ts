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

const message = (text: string) => `const m = { empty: { defaultMessage: "${text}", id: "a" } };`;

describe("hyperlocalise/one-nothing-found", () => {
  it("reports a message about filters that leave nothing", () => {
    expect(lint("one-nothing-found", message("No jobs match these filters."))).toHaveLength(1);
    expect(lint("one-nothing-found", message("No jobs match your search or filter."))).toHaveLength(
      1,
    );
  });

  it("allows other empty lists, and the one line of a menu", () => {
    expect(lint("one-nothing-found", message("No jobs yet"))).toEqual([]);
    expect(lint("one-nothing-found", message("No matching languages"))).toEqual([]);
    expect(lint("one-nothing-found", message("Jobs that match these filters"))).toEqual([]);
  });
});
