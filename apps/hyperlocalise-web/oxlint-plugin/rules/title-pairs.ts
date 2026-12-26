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

/** The gap between a title and the grey text under it, by the role of the title. */
const GAPS = new Map([
  ["page-title", "0.5u"],
  ["section-title", "0.5u"],
  ["card-title", "0.5u"],
  ["group-title", "0.25u"],
]);
const TEXT_SIZE = "small";

function isText(element: ESTree.JSXElement) {
  const name = elementName(element);
  return name === "Text" || name === "TypographyP";
}

export default defineRule({
  meta: {
    type: "problem",
    docs: {
      description: "Require the text size and gap that belong with each kind of title.",
    },
  },
  create(context) {
    return {
      JSXElement(node) {
        if (elementName(node) !== "Rows") return;
        const gap = textAttribute(node, "spacing");
        const children = childElements(node);

        children.forEach((shown, index) => {
          const title = shown.find((element) => elementName(element) === "Title");
          const role = title && textAttribute(title, "typographyRole");
          const pairGap = role && GAPS.get(role);
          if (!pairGap) return;

          const under = children[index + 1] ?? [];
          // Text that stands in for a table or form is the content, not a description of the title.
          if (!under.every(isText)) return;
          for (const text of under) {
            // Other tones are messages, not a description of the title.
            if (textAttribute(text, "tone") !== "subtle") continue;
            if (gap === pairGap && textAttribute(text, "size") === TEXT_SIZE) continue;
            context.report({
              node: text.openingElement,
              message: `Text under a ${role} has size="${TEXT_SIZE}", in Rows with spacing="${pairGap}". Section and PageHeader set both for you.`,
            });
          }
        });
      },
    };
  },
});
