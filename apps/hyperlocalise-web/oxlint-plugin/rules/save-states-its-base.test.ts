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

const RULE = "save-states-its-base";

describe("hyperlocalise/save-states-its-base", () => {
  it("allows a save that says what the person was shown, also when it may not know", () => {
    expect(
      lint(
        RULE,
        `client.cat.saveTranslation(org, project, { text, baseVersion, baseSourceText });
        client.cat.saveTranslation(org, project, {
          text,
          ...(version === undefined ? {} : { baseVersion: version }),
          ...(source === undefined ? {} : { baseSourceText: source }),
        });
        client.cat.saveTranslation(org, project, body);
        zendesk.saveTranslation(org, project, { text });
        const live = { case: "saveTranslation", value: { text, baseSourceText, group } };`,
      ),
    ).toEqual([]);
  });

  it("reports a REST save without its source or version", () => {
    expect(
      lint(
        RULE,
        `client!.cat.saveTranslation(org, project, { text, baseVersion });
        client.cat.saveTranslation(org, project, { text, ...(qa ? { qa } : {}) });`,
      ),
    ).toHaveLength(2);
  });

  it("reports a live save without its source, or without the texts of its strings", () => {
    expect(
      lint(
        RULE,
        `const one = { case: "saveTranslation", value: { text } };
        const all = {
          case: "saveTranslation",
          value: { text, baseSourceText, group: { sourcePath: "*" } },
        };`,
      ),
    ).toHaveLength(2);
  });
});
