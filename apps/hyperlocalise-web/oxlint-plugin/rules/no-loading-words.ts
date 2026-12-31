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

const MESSAGE =
  "Show what loads as grey shapes, not in words: LoadingRows, LoadingText, LoadingFields or LoadingValue from components/ui/loading-shapes, with this message as their label. Work that someone started names itself with OperationProgress.";

/** `loading`, `loadingFiles`, `previewLoading`. */
const LOADING_KEY = /^loading([A-Z]|$)|Loading$/;

/** These say their words only to screen readers. */
const HIDDEN_IN = new Set(["VisuallyHidden", "OptionNote"]);

function isLoadingMessage(node: ESTree.Node | null | undefined): boolean {
  return (
    node?.type === "MemberExpression" &&
    node.property.type === "Identifier" &&
    LOADING_KEY.test(node.property.name)
  );
}

/** Whether people see the words: they stand among other content, and not in a label. */
function isShown(node: ESTree.Node): boolean {
  let child: ESTree.Node = node;
  for (let parent = node.parent as ESTree.Node | null; parent; parent = parent.parent) {
    if (parent.type === "JSXAttribute") {
      return parent.name.type !== "JSXIdentifier" || !/label$|^loading$/i.test(parent.name.name);
    }
    if (parent.type === "JSXElement" && parent !== child) {
      if (HIDDEN_IN.has(elementName(parent) ?? "")) return false;
    }
    if (parent.type === "Program") return true;
    child = parent;
  }
  return true;
}

/** Reports a message such as `messages.loadingFiles` that people see while they wait. */
export default defineRule({
  meta: {
    type: "suggestion",
    docs: { description: "Show loading content as skeletons instead of words." },
  },
  create(context) {
    return {
      JSXElement(node) {
        if (elementName(node) !== "FormattedMessage") return;
        const isLoading = node.openingElement.attributes.some(
          (attribute) =>
            attribute.type === "JSXSpreadAttribute" && isLoadingMessage(attribute.argument),
        );
        if (isLoading && isShown(node)) context.report({ node, message: MESSAGE });
      },
      CallExpression(node) {
        const { callee } = node;
        if (
          callee.type !== "MemberExpression" ||
          callee.property.type !== "Identifier" ||
          callee.property.name !== "formatMessage" ||
          !isLoadingMessage(node.arguments[0])
        ) {
          return;
        }
        // In plain code the words may go to a label, which can't be seen from here.
        if (node.parent?.type !== "JSXExpressionContainer") return;
        if (isShown(node)) context.report({ node, message: MESSAGE });
      },
    };
  },
});
