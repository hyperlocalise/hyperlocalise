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

// Elements without a role of their own, and our components that render one.
const PLAIN_ELEMENTS = new Set([
  "div",
  "p",
  "span",
  "Box",
  "Column",
  "Columns",
  "Grid",
  "Inline",
  "Row",
  "Rows",
  "Skeleton",
  "Text",
]);
const PLAIN_TAGS = new Set(["div", "p", "span"]);

const MESSAGE =
  "Screen readers ignore a name on an element without a role. Add a role that fits, such as group or img, or replace the name with a VisuallyHidden child.";

function attribute(element: ESTree.JSXOpeningElement, name: string) {
  return element.attributes.find(
    (item): item is ESTree.JSXAttribute =>
      item.type === "JSXAttribute" && item.name.type === "JSXIdentifier" && item.name.name === name,
  );
}

/** Whether `tagName` or `render` turns the component into an element that may have a role. */
function rendersOtherElement(element: ESTree.JSXOpeningElement) {
  if (attribute(element, "render")) return true;
  const tagName = attribute(element, "tagName");
  if (!tagName) return false;
  const { value } = tagName;
  return !(
    value?.type === "Literal" &&
    typeof value.value === "string" &&
    PLAIN_TAGS.has(value.value)
  );
}

export default defineRule({
  meta: {
    type: "problem",
    docs: {
      description: "Disallow aria-label and aria-labelledby on elements without a role.",
    },
  },
  create(context) {
    return {
      JSXOpeningElement(node) {
        if (node.name.type !== "JSXIdentifier" || !PLAIN_ELEMENTS.has(node.name.name)) return;
        const name = attribute(node, "aria-label") ?? attribute(node, "aria-labelledby");
        if (!name || attribute(node, "role") || rendersOtherElement(node)) return;
        // Spread props may carry the role.
        if (node.attributes.some((item) => item.type === "JSXSpreadAttribute")) return;
        context.report({ node: name, message: MESSAGE });
      },
    };
  },
});
