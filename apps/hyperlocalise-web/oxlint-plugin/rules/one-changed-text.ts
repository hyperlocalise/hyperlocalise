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
  "Changed text looks the same everywhere. Use ChangedText from @/components/ui/changed-text, which marks the words that differ.";

export default defineRule({
  meta: {
    type: "problem",
    docs: {
      description: "Disallow hand-made <del> and <ins>. Old and new text is ChangedText.",
    },
  },
  create(context) {
    return {
      JSXOpeningElement(node) {
        if (node.name.type !== "JSXIdentifier") return;
        if (node.name.name !== "del" && node.name.name !== "ins") return;
        context.report({ node, message: MESSAGE });
      },
    };
  },
});
