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

// "Reason (optional)", "Timeout (ms, optional)", and help or a placeholder that starts with
// "Optional". "Optional (empty text)" names a choice.
const OPTIONAL = /\((?:\w+, )?[Oo]ptional\)|^Optional(?! \()/;

const OPTIONAL_MESSAGE =
  'Say that a field can stay empty with "optional" on its FieldLabel, Label or OptionRow, and not in its name, help or placeholder. The word then has one look and one place.';
const STAR_MESSAGE =
  "Don't mark a field that must be filled in with a star. Mark the others with `optional`, and let the button say what is missing.";

function messageText(node: ESTree.Node | null | undefined): string | null {
  if (node?.type === "JSXExpressionContainer") return messageText(node.expression);
  if (node?.type === "Literal" && typeof node.value === "string") return node.value;
  if (node?.type === "TemplateLiteral" && node.quasis.length === 1)
    return node.quasis[0]?.value.cooked ?? null;
  return null;
}

const LABELS = new Set(["FieldLabel", "FieldTitle", "Label", "label"]);

/** Whether it is part of the name of a field. A star elsewhere can be a footnote. */
function isInLabel(node: ESTree.Node) {
  for (let parent = node.parent; parent; parent = parent.parent) {
    if (parent.type === "JSXElement") {
      const { name } = parent.openingElement;
      if (name.type === "JSXIdentifier" && LABELS.has(name.name)) return true;
    }
    if (parent.type === "JSXAttribute") return parent.name.name === "label";
  }
  return false;
}

export default defineRule({
  meta: {
    type: "suggestion",
    docs: { description: "Mark the fields that people can leave empty in one way." },
  },
  create(context) {
    const checkMessage = (value: ESTree.Node | null | undefined) => {
      if (value && OPTIONAL.test(messageText(value) ?? ""))
        context.report({ node: value, message: OPTIONAL_MESSAGE });
    };
    const checkStar = (node: ESTree.Node, text: string | null) => {
      if (text?.trim() === "*" && isInLabel(node)) context.report({ node, message: STAR_MESSAGE });
    };
    return {
      Property(node) {
        if (node.key.type === "Identifier" && node.key.name === "defaultMessage")
          checkMessage(node.value);
      },
      JSXAttribute(node) {
        if (node.name.type === "JSXIdentifier" && node.name.name === "defaultMessage")
          checkMessage(node.value);
      },
      JSXText(node) {
        checkStar(node, node.value);
      },
      JSXExpressionContainer(node) {
        if (node.parent.type !== "JSXAttribute") checkStar(node, messageText(node));
      },
    };
  },
});
