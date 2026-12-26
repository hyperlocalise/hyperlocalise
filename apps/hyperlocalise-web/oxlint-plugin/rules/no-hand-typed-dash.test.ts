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

describe("hyperlocalise/no-hand-typed-dash", () => {
  it("reports a dash that stands for no value", () => {
    expect(
      lint(
        "no-hand-typed-dash",
        `const due = date ?? "—";
        const count = known ? total : "–";
        const messages = defineMessages({ empty: { defaultMessage: "—" } });
        const cell = <td>
          —
        </td>;`,
      ),
    ).toHaveLength(4);
  });

  it("allows the component, and dashes that do another job", () => {
    expect(
      lint(
        "no-hand-typed-dash",
        `const cell = <td><NoValue /></td>;
        const title = parts.join(" — ");
        const isDash = text === "—";
        const characters = ["–", "—"];
        const range = "10–20";
        const months = <p>{first} – {last}</p>;
        const hyphen = "-";`,
      ),
    ).toEqual([]);
  });
});
