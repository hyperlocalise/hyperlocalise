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

describe("hyperlocalise/no-em-dash-copy", () => {
  it("allows copy without em dashes, dashes in comments and the empty-cell dash", () => {
    expect(
      lint(
        "no-em-dash-copy",
        `// A comment may use one — like this.
        const a = "Translation changed. Run a scan to recheck.";
        const empty = value ?? "—";
        const cell = <td>—</td>;`,
      ),
    ).toEqual([]);
  });

  it("reports an em dash in a message, a template and JSX text", () => {
    expect(
      lint(
        "no-em-dash-copy",
        `const messages = defineMessages({ a: { defaultMessage: "Changed — run a scan" } });
        const more = \`\${count} more — use the filters\`;
        const saved = <p>Saved — nice</p>;`,
      ),
    ).toHaveLength(3);
  });
});
