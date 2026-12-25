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

import packageImports from "../package-imports.json" with { type: "json" };
import { lint as lintFile } from "../test/lint.ts";

const inPackage = "src/packages/documents/editing-text/text-editor.tsx";
const inApp = "src/components/example.tsx";

function lint(source: string, path: string, options?: object) {
  return lintFile("package-boundaries", source, options, path);
}

describe("hyperlocalise/package-boundaries", () => {
  it("lets a package use its own files, other packages' public files and the design system", () => {
    expect(
      lint(
        `import { a } from "./linking/link-dialog";
         import { b } from "@/packages/documents/editing-text/linking/link-dialog";
         import { c } from "@/packages/workspace/onboarding/tip";
         import { d } from "@/components/ui/button";
         import { e } from "@/lib/primitives/cn";
         import { f } from "@/lib/primitives/browser-local-storage/browser-local-storage";
         import { g } from "react";
         import { h } from "@/hooks/use-range-selection";
         import { i } from "@/lib/i18n/locale-display-names.messages";
         import { j } from "@/lib/time-zone/format-timestamp";
         import { k } from "@/lib/time-zone/calendar-day";
         import { l } from "@/hooks/use-action";
         import { m } from "@/components/issue-tracker/issue-tracker-icon";
         import { n } from "@/components/locale-menu/locales-menu";`,
        inPackage,
      ),
    ).toEqual([]);
  });

  it("reports app code and libraries that fetch or navigate", () => {
    expect(
      lint(
        `import { a } from "@/lib/api/client";
         import { b } from "../../../components/billing/credits";
         import type { C } from "@/hooks/use-organization";
         import { useRouter } from "next/navigation";
         import { useQuery } from "@tanstack/react-query";`,
        inPackage,
      ),
    ).toHaveLength(5);
  });

  it("keeps a package's folders private to it", () => {
    const source = `import { a } from "@/packages/workspace/onboarding/store/tips-store";
      import { b } from "@/packages/workspace/onboarding/tip";`;
    expect(lint(source, inApp)).toHaveLength(1);
    expect(lint(source, inPackage)).toHaveLength(1);
  });

  it("asks for folders named after what people do", () => {
    const at = (path: string) => lint("export {};", `src/packages/${path}/file.ts`);
    expect(at("documents/editing-text/linking")).toEqual([]);
    expect(at("documents/editing-text/store")).toEqual([]);
    expect(at("documents/editing-text/components")[0]).toContain("Name the folder components");
    expect(at("documents/text-editor")[0]).toContain("Name the folder text-editor");
    expect(at("documents/editing-text/linking/opening")[0]).toContain("too deep");
  });

  it("asks for a package to be in the folder of its area", () => {
    const at = (path: string) => lint("export {};", `src/packages/${path}/file.ts`);
    expect(at("editing-text")[0]).toContain("folder of its area");
    expect(at("editing-text/linking")[0]).toContain("folder of its area");
    expect(at("shared/editing-text")[0]).toContain("folder of its area");
  });

  it("lets an older file keep the imports on its list, and asks to shorten it", () => {
    const allowed = { [inApp]: ["src/packages/workspace/onboarding/store/tips-store"] };
    const source = `import { a } from "@/packages/workspace/onboarding/store/tips-store";`;
    expect(lint(source, inApp, { allowed })).toEqual([]);
    expect(lint("export {};", inApp, { allowed })[0]).toContain("no longer needs");
  });

  it("lists only files that exist", () => {
    const missing = Object.keys(packageImports).filter(
      (path) => !existsSync(fileURLToPath(new URL(`../../${path}`, import.meta.url))),
    );
    expect(missing).toEqual([]);
  });
});
