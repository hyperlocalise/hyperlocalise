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

describe("hyperlocalise/require-title-role", () => {
  it("allows Title and Text", () => {
    expect(
      lint(
        "require-title-role",
        `import { Text, Title } from "@/components/ui/typography";
        const a = <Title tagName="h1" typographyRole="page-title">Jobs</Title>;`,
      ),
    ).toEqual([]);
  });

  it("reports the marketing headings, also under another name", () => {
    expect(
      lint(
        "require-title-role",
        `import { TypographyH1, TypographyH4 as Heading, TypographyP } from "@/components/ui/typography";`,
      ),
    ).toHaveLength(2);
  });

  it("reports a title that sets its own size or weight", () => {
    expect(
      lint(
        "require-title-role",
        `const a = <Title tagName="h2" size="small">Jobs</Title>;
        const b = <Title tagName="h2" typographyRole="card-title" weight="medium">Jobs</Title>;
        const c = <Text size="small" weight="medium">Jobs</Text>;`,
      ),
    ).toHaveLength(2);
  });

  it("leaves other modules alone", () => {
    expect(lint("require-title-role", `import { TypographyH1 } from "./sample-page";`)).toEqual([]);
  });
});
