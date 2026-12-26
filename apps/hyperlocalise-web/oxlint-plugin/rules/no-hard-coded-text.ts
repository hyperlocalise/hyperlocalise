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

const TEXT_ATTRIBUTE =
  /^(?:alt|aria-(?:description|label|placeholder|roledescription|valuetext)|description|label|placeholder|title|[a-z]\w*(?:Description|Label|Placeholder|Title))$/u;
// What people read as code: commands, keys on the keyboard and identifiers.
const CODE_ELEMENTS = new Set(["code", "kbd", "Kbd", "pre", "samp"]);
// Shorter runs of letters are mostly units, keys and symbols.
const WORDS = /\p{L}{3,}/gu;
// Web addresses, email addresses and identifiers, such as `name@company.com` or `checkout-cta`.
const CODE_TEXT = /^(?:https?:\/\/\S*|[a-z0-9*]+(?:[-_./:@]+[a-z0-9*…]+)+\/?)$/u;
const LIST_ITEM = /^[a-z0-9]+$/u;
// References in a workflow, such as `{{ trigger.jobId }}`.
const WORKFLOW_REFERENCE = /\{\{[^{}]*\}\}/gu;

/** Whether `text` is code, or a list with code in it, such as `main, release/*`. */
function isCode(text: string) {
  if (/^\{\s*"[^]*\}$/u.test(text)) return true;
  const items = text.split(/\s*[,\n]\s*/u);
  return (
    items.some((item) => CODE_TEXT.test(item)) &&
    items.every((item) => CODE_TEXT.test(item) || LIST_ITEM.test(item))
  );
}

const MESSAGE =
  "People see this text in English in every language. Put it in the component's .messages.ts file and use FormattedMessage or intl.formatMessage.";

function elementName(node: ESTree.JSXOpeningElement) {
  return node.name.type === "JSXIdentifier" ? node.name.name : "";
}

/** Its props hold the message itself. */
function isMessageElement(node: ESTree.Node) {
  return node.type === "JSXOpeningElement" && elementName(node) === "FormattedMessage";
}

function isInCode(node: ESTree.Node) {
  const parent = node.parent;
  return parent?.type === "JSXElement" && CODE_ELEMENTS.has(elementName(parent.openingElement));
}

export default defineRule({
  meta: {
    type: "problem",
    docs: {
      description: "Disallow English text written straight into components.",
    },
    schema: [
      {
        type: "object",
        // Words that stay the same in every language, such as names and abbreviations.
        properties: { allow: { type: "array", items: { type: "string" } } },
        additionalProperties: false,
      },
    ],
    defaultOptions: [{ allow: [] }],
  },
  create(context) {
    const options = context.options[0] as { allow?: string[] } | undefined;
    const allowed = new Set(options?.allow);

    function isText(value: string) {
      const text = value.trim();
      if (isCode(text)) return false;
      return (text.replace(WORKFLOW_REFERENCE, " ").match(WORDS) ?? []).some(
        (word) => !allowed.has(word),
      );
    }

    /** The parts of `node` that are written in the code and shown as text. */
    function hardCodedText(node: ESTree.Node | null): ESTree.Node[] {
      switch (node?.type) {
        case "Literal":
          return typeof node.value === "string" && isText(node.value) ? [node] : [];
        case "TemplateLiteral":
          return isText(node.quasis.map((quasi) => quasi.value.cooked ?? "").join("0"))
            ? [node]
            : node.expressions.flatMap(hardCodedText);
        case "JSXExpressionContainer":
          return hardCodedText(node.expression);
        case "ConditionalExpression":
          return [...hardCodedText(node.consequent), ...hardCodedText(node.alternate)];
        case "LogicalExpression":
          return [
            ...(node.operator === "&&" ? [] : hardCodedText(node.left)),
            ...hardCodedText(node.right),
          ];
        default:
          return [];
      }
    }

    function report(node: ESTree.Node) {
      context.report({ node, message: MESSAGE });
    }

    return {
      JSXText(node) {
        if (isText(node.value) && !isInCode(node)) report(node);
      },
      JSXExpressionContainer(node) {
        if (node.parent.type === "JSXAttribute" || isInCode(node)) return;
        hardCodedText(node).forEach(report);
      },
      JSXAttribute(node) {
        if (node.name.type !== "JSXIdentifier" || !TEXT_ATTRIBUTE.test(node.name.name)) return;
        if (isMessageElement(node.parent)) return;
        hardCodedText(node.value).forEach(report);
      },
    };
  },
});
