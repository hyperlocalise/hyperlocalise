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

describe("hyperlocalise/one-chart-look", () => {
  it("reports chart libraries", () => {
    expect(
      lint(
        "one-chart-look",
        `import { Bar } from "recharts";
        import { Group } from "@visx/group";
        const chart = import("chart.js/auto");`,
      ),
    ).toHaveLength(3);
  });

  it("reports chart colors picked by hand", () => {
    expect(
      lint(
        "one-chart-look",
        `const color = "var(--chart-2)";
        const other = "var(--chart-other)";
        const swatch = <span className="size-2 bg-chart-band-1" />;
        const fill = \`text-chart-\${1} fill-chart-3\`;`,
      ),
    ).toHaveLength(4);
  });

  it("reports bars drawn by hand", () => {
    expect(
      lint(
        "one-chart-look",
        `const a = <span style={{ width: \`\${share * 100}%\` }} />;
        const b = <span style={{ height: \`\${total ? 1 : 2}%\`, background: color }} />;
        const c = <span style={{ flexGrow: part.share }} />;
        const d = <span style={{ width: known ? \`\${share}%\` : 0 }} />;`,
      ),
    ).toHaveLength(4);
  });

  it("allows the components, fixed sizes, and boxes at a place", () => {
    expect(
      lint(
        "one-chart-look",
        `import { BarChart } from "@/components/ui/bar-chart";
        const color = "teal";
        const name = "sidebar-chart-icon";
        const a = <div style={{ width: "50%" }} />;
        const b = <div style={{ height: \`\${rows * 2}rem\` }} />;
        const c = <div style={{ flexGrow: 1 }} />;
        const region = <div style={{ left: \`\${x}%\`, width: \`\${w}%\` }} />;`,
      ),
    ).toEqual([]);
  });
});
