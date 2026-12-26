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

const RULE = "require-text-language";

describe("hyperlocalise/require-text-language", () => {
  it("allows text that says its language, and text in the page's own", () => {
    expect(
      lint(
        RULE,
        `const a = <Text dir="auto" lang={contentLang(locale)}>{text}</Text>;
        const b = <Text dir="auto" lang="">{person.name}</Text>;
        const c = <Text>{label}</Text>;
        const d = <Text dir="ltr">{key}</Text>;`,
      ),
    ).toEqual([]);
  });

  it("reports text that can be in any language and doesn't say which", () => {
    expect(
      lint(
        RULE,
        `const a = <Text dir="auto">{text}</Text>;
        const b = <textarea dir={forms ? undefined : "auto"} value={text} />;`,
      ),
    ).toHaveLength(2);
  });
});
