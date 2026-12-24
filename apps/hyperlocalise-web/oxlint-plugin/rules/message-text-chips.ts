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

const COMPONENT = "@/components/content-editor/message-format/message-text";

/** Names that hold the text of a string or of its translation, such as `entry.targetText`. */
const MESSAGE_TEXT = /^(?:source|target)Text$/;

type Node = { type: string; [key: string]: unknown };

/** The last name in `sourceText` or `match.entry.sourceText`. */
function lastName(node: Node): string | null {
  if (node.type === "Identifier") return node.name as string;
  if (node.type === "ChainExpression") return lastName(node.expression as Node);
  if (node.type === "MemberExpression" && !node.computed) return lastName(node.property as Node);
  return null;
}

export default defineRule({
  meta: {
    type: "problem",
    docs: {
      description: "Source texts and translations show their placeholders and tags as chips.",
    },
  },
  create(context) {
    return {
      JSXExpressionContainer(node) {
        const parent = node.parent.type;
        if (parent !== "JSXElement" && parent !== "JSXFragment") return;
        const component =
          node.parent.type === "JSXElement" ? node.parent.openingElement.name : null;
        // The whole of a text that is cut off, as it is saved. Chips don't fit the dark tooltip.
        if (component?.type === "JSXIdentifier" && component.name === "TooltipContent") return;
        const expression = node.expression as unknown as Node;
        const name = lastName(expression);
        const callee =
          expression.type === "CallExpression" ? lastName(expression.callee as Node) : null;
        if ((name && MESSAGE_TEXT.test(name)) || callee === "formatInternalMarkupForDisplay") {
          context.report({
            node,
            message: `Placeholders and tags look like words here. Show the text with MessageText from ${COMPONENT}.`,
          });
        }
      },
    };
  },
});
