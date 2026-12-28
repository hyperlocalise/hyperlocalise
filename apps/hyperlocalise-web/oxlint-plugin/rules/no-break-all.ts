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
import { defineRule } from "@oxlint/plugins";

import { baseClass, visitClassTokens } from "../class-tokens.ts";

export default defineRule({
  meta: {
    type: "problem",
    docs: { description: "Break lines the way the language does." },
  },
  create: visitClassTokens((node, tokens, context) => {
    const name = tokens.map(baseClass).find((token) => /^(?:break-all|hyphens-auto)$/u.test(token));
    if (!name) return;
    context.report({
      node,
      message:
        name === "break-all"
          ? "break-all cuts words in two, also when the next line has room for them. Use wrap-anywhere, which only cuts what doesn't fit on a line."
          : "A translator can't tell a hyphen we added from one in the text. Remove hyphens-auto.",
    });
  }),
});
