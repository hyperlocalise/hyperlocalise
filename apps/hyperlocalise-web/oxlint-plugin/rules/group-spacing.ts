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

import { childElements, elementName, textAttribute } from "../jsx.ts";

function gapOf(rows: ESTree.JSXElement) {
  const gap = textAttribute(rows, "spacing");
  return gap ? Number.parseFloat(gap) : 0;
}

/** Placeholders copy the spacing of the content they stand in for. */
function isPlaceholder(rows: ESTree.JSXElement) {
  const children = childElements(rows).flat();
  return children.length > 0 && children.every((child) => elementName(child) === "Skeleton");
}

export default defineRule({
  meta: {
    type: "problem",
    docs: {
      description: "Require twice as much space around a group as inside it.",
    },
  },
  create(context) {
    return {
      JSXElement(node) {
        if (elementName(node) !== "Rows") return;
        const outside = gapOf(node);
        if (outside === 0) return;

        for (const group of childElements(node).flat()) {
          if (elementName(group) !== "Rows" || isPlaceholder(group)) continue;
          const inside = gapOf(group);
          if (outside >= inside * 2) continue;
          context.report({
            node: group.openingElement,
            message: `This group has ${inside}u inside and only ${outside}u around it. Use at least ${inside * 2}u around it, or less inside, so people see where the group ends.`,
          });
        }
      },
    };
  },
});
