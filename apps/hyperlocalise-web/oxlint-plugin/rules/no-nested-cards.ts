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
import { defineRule, type ESTree } from "@oxlint/plugins";

import { elementName } from "../jsx.ts";

export default defineRule({
  meta: {
    type: "problem",
    docs: {
      description: "Disallow a card inside a card.",
    },
  },
  create(context) {
    return {
      JSXElement(node) {
        if (elementName(node) !== "Card") return;
        for (let parent: ESTree.Node | null = node.parent; parent; parent = parent.parent) {
          if (parent.type !== "JSXElement" || elementName(parent) !== "Card") continue;
          context.report({
            node: node.openingElement,
            message: "Don't put a card inside a card. Use Section, space or a Separator instead.",
          });
          return;
        }
      },
    };
  },
});
