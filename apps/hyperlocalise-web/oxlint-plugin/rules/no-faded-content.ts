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

import { visitClassTokens } from "../class-tokens.ts";

// Without a variant in front: a fade on hover, while dragging or while entering is motion.
const FADED = /^!?opacity-(?:[1-9]\d?|\[0?\.\d+\])!?$/u;

export default defineRule({
  meta: {
    type: "problem",
    docs: {
      description: "Keep content at full strength: a faded text or control is hard to read.",
    },
  },
  create: visitClassTokens((node, tokens, context) => {
    const faded = tokens.find((token) => FADED.test(token));
    // A texture that blends into the picture under it.
    if (!faded || tokens.some((token) => token.startsWith("mix-blend-"))) return;
    context.report({
      node,
      message: `"${faded}" fades what people read. For quieter text or icons use text-muted-foreground, for what people can't change ViewOnlyFields or dark plain text, and while something loads a Spinner beside it. For a button that can't be used yet, write disabled:opacity-50.`,
    });
  }),
});
