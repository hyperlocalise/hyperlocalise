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
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

import { compile } from "tailwindcss";
import { describe, expect, it } from "vite-plus/test";

import { cn } from "./cn";

const require = createRequire(import.meta.url);

const read = (file: string) => readFileSync(new URL(file, import.meta.url), "utf8");

async function buildCss(classNames: string[]) {
  const input = `@import "tailwindcss";\n${read("./theme.css")}\n${read("./base.css")}`;
  const compiler = await compile(input, {
    base: import.meta.dirname,
    loadStylesheet: async (id, base) => {
      const file = require.resolve(id === "tailwindcss" ? "tailwindcss/index.css" : id);
      return { path: file, base: path.dirname(file) || base, content: readFileSync(file, "utf8") };
    },
  });
  return compiler.build(classNames);
}

describe("theme.css", () => {
  it("gives Tailwind the design-system utilities", async () => {
    const css = await buildCss([
      "bg-primary-solid",
      "text-2xs",
      "shadow-raised",
      "z-popover",
      "duration-move",
    ]);

    expect(css).toContain("background-color: var(--primary-solid)");
    expect(css).toContain("font-size: 0.6875rem");
    expect(css).toContain("var(--surface-raised-shadow)");
    expect(css).toContain("z-index: var(--layer-popover)");
    expect(css).toContain("transition-duration: var(--duration-move)");
  });

  it("turns off Tailwind's default palette", async () => {
    expect(await buildCss(["bg-emerald-500"])).not.toContain("bg-emerald-500");
  });

  it("switches theme by class and by data-theme", async () => {
    const css = await buildCss(["dark:bg-card"]);

    expect(css).toMatch(/\.dark,\s*\[data-theme="dark"\] \{/);
    expect(css).toMatch(/\.light,\s*\[data-theme="light"\] \{/);
    expect(css).toMatch(/:is\(\.dark \*, ?\[data-theme="?dark"?\] \*\)/);
  });
});

describe("cn", () => {
  it("lets a later class replace a design-system token class", () => {
    expect(cn("z-popover", "z-50")).toBe("z-50");
    expect(cn("shadow-raised", "shadow-none")).toBe("shadow-none");
    expect(cn("text-xs text-muted-foreground", "text-2xs")).toBe("text-muted-foreground text-2xs");
  });
});
