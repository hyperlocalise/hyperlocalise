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
  "With one option always chosen, use SegmentedControl from @/components/ui/segmented-control. ToggleGroup, whose chosen buttons are filled black, is for several at once, or for none.";

export default defineRule({
  meta: {
    type: "problem",
    docs: {
      description:
        "A choice of one is a SegmentedControl. A ToggleGroup turns on several, or none.",
    },
  },
  create(context) {
    return {
      JSXOpeningElement(node) {
        if (node.name.type !== "JSXIdentifier" || node.name.name !== "ToggleGroup") return;
        // `value={[filter]}` always holds one. Where nothing may be chosen, the array can be empty.
        const holdsOne = node.attributes.some(
          (attribute) =>
            attribute.type === "JSXAttribute" &&
            attribute.name.name === "value" &&
            attribute.value?.type === "JSXExpressionContainer" &&
            attribute.value.expression.type === "ArrayExpression" &&
            attribute.value.expression.elements.length === 1 &&
            attribute.value.expression.elements[0]?.type !== "SpreadElement",
        );
        if (holdsOne) context.report({ node, message: MESSAGE });
      },
    };
  },
});
