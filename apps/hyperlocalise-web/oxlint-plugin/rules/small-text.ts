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

// Keys and code are one size smaller than the text beside them. A corner or a fixed size makes a
// badge, a count or initials.
const ALLOWED = /^(?:font-mono|tabular-nums|rounded(?:-.+)?|size-.+)$/u;

export default defineRule({
  meta: {
    type: "problem",
    docs: { description: "11px text is only for badges, counts, keys and code." },
  },
  create: visitClassTokens((node, tokens, context) => {
    const names = tokens.map(baseClass);
    if (!names.some((name) => /^text-(?:2xs|\[(?:[1-9]|1[01])(?:\.\d+)?px\])$/u.test(name))) return;
    if (names.some((name) => ALLOWED.test(name))) return;
    context.report({
      node,
      message:
        "11px is only for badges, counts, keys and code. Labels, dates and second lines are 12px (text-xs), and sentences are 14px.",
    });
  }),
});
