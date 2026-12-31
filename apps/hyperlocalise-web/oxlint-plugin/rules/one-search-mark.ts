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

const MESSAGE =
  "Mark what a search found with SearchMatch from components/ui/search-match, so that found words look the same everywhere. Pale amber and blue marks have other meanings.";

/** Reports a `<mark>` that a feature draws itself. */
export default defineRule({
  meta: {
    type: "suggestion",
    docs: { description: "Require SearchMatch for the words that a search found." },
  },
  create(context) {
    return {
      JSXOpeningElement(node) {
        if (node.name.type === "JSXIdentifier" && node.name.name === "mark") {
          context.report({ node, message: MESSAGE });
        }
      },
    };
  },
});
