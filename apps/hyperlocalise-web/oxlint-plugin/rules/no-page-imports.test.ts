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
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vite-plus/test";

import pageImports from "../page-imports.json" with { type: "json" };
import { lint as lintFile } from "../test/lint.ts";

const file = "src/components/example.tsx";

function lint(source: string, options?: object, path = file) {
  return lintFile("no-page-imports", source, options, path);
}

describe("hyperlocalise/no-page-imports", () => {
  it("reports every way to import from a page", () => {
    expect(
      lint(
        `import { a } from "@/app/[lang]/a";
         import type { B } from "../app/b";
         export { c } from "@/app/c";
         export * from "@/app/d";
         const e = import("@/app/e");
         type F = import("@/app/f").F;`,
      ),
    ).toHaveLength(6);
  });

  it("allows shared code and packages", () => {
    expect(
      lint(
        `import { a } from "@/components/app-shell/a";
         import { b } from "./app";
         import { c } from "app";`,
      ),
    ).toEqual([]);
  });

  it("leaves pages and files outside src alone", () => {
    const source = `import { a } from "@/app/a";`;
    expect(lint(source, undefined, "src/app/b.tsx")).toEqual([]);
    expect(lint(source, undefined, ".storybook/preview.tsx")).toEqual([]);
  });

  it("lets an older file keep the imports on its list, but no others", () => {
    const options = { allowed: { [file]: ["src/app/a"] } };
    expect(lint(`import { a } from "@/app/a";`, options)).toEqual([]);

    const source = `import { a } from "@/app/a"; import { b } from "@/app/b";`;
    expect(lint(source, options)).toHaveLength(1);
  });

  it("asks to take an import off the list once it is gone", () => {
    const reports = lint("export {};", { allowed: { [file]: ["src/app/a"] } });
    expect(reports).toHaveLength(1);
    expect(reports[0]).toContain("no longer imports src/app/a");
  });

  it("lists only files that exist", () => {
    const missing = Object.keys(pageImports).filter(
      (path) => !existsSync(fileURLToPath(new URL(`../../${path}`, import.meta.url))),
    );
    expect(missing).toEqual([]);
  });
});
