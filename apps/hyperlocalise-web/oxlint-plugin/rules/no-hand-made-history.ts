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

import { elementName, textAttribute } from "../jsx.ts";

/** Whether a list has an order, or nothing when the element is no list. */
function listOrder(element: ESTree.JSXElement): "ordered" | "plain" | undefined {
  const name = elementName(element);
  const tag = textAttribute(element, "tagName") ?? name;
  if (tag === "ol") return "ordered";
  if (tag === "ul") return "plain";
  if (name !== "List") return undefined;
  const ordered = element.openingElement.attributes.some(
    (attribute) => attribute.type === "JSXAttribute" && attribute.name.name === "ordered",
  );
  return ordered ? "ordered" : "plain";
}

/** Reports a list in order of time, with a time in each row, that is no `Timeline`. */
export default defineRule({
  meta: {
    type: "suggestion",
    docs: { description: "Disallow histories and activity lists made by hand." },
  },
  create(context) {
    const reported = new Set<ESTree.Node>();
    return {
      JSXElement(node) {
        const name = elementName(node);
        if (name !== "time" && name !== "RelativeTime") return;
        for (let parent: ESTree.Node | null = node.parent; parent; parent = parent.parent) {
          if (parent.type !== "JSXElement") continue;
          const order = listOrder(parent);
          if (!order) continue;
          if (order === "ordered" && !reported.has(parent)) {
            reported.add(parent);
            context.report({
              node: parent.openingElement,
              message:
                "Use Timeline with TimelineEntry for what happened to something. Every history then has the same days, pictures, marks and way back.",
            });
          }
          return;
        }
      },
    };
  },
});
