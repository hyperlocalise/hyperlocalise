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

const NAME_ATTRIBUTES = new Set(["aria-label", "aria-labelledby", "title"]);
const TEXT_COMPONENTS = new Set(["FormattedMessage", "VisuallyHidden"]);

const MESSAGE =
  'Screen readers announce this icon button as just "button". Give it an aria-label with a translated message, or a VisuallyHidden child.';

function attribute(element: ESTree.JSXElement, name: string) {
  return element.openingElement.attributes.find(
    (item): item is ESTree.JSXAttribute =>
      item.type === "JSXAttribute" && item.name.type === "JSXIdentifier" && item.name.name === name,
  );
}

function isIconButton(element: ESTree.JSXElement) {
  const { name } = element.openingElement;
  if (name.type !== "JSXIdentifier" || name.name !== "Button") return false;
  const size = attribute(element, "size")?.value;
  return (
    size?.type === "Literal" && typeof size.value === "string" && /^icon(?:-|$)/u.test(size.value)
  );
}

/** Whether `node` can put text in the button. Expressions we can't read count as text. */
function hasText(node: ESTree.Node): boolean {
  switch (node.type) {
    case "JSXText":
      return node.value.trim() !== "";
    case "Literal":
      return typeof node.value === "string" && node.value.trim() !== "";
    case "JSXElement": {
      const { name } = node.openingElement;
      if (name.type === "JSXIdentifier" && TEXT_COMPONENTS.has(name.name)) return true;
      return hasOwnName(node) || node.children.some(hasText);
    }
    case "JSXFragment":
      return node.children.some(hasText);
    case "JSXExpressionContainer":
      return hasText(node.expression);
    case "ConditionalExpression":
      return hasText(node.consequent) || hasText(node.alternate);
    case "LogicalExpression":
      return hasText(node.right);
    case "JSXEmptyExpression":
      return false;
    default:
      return true;
  }
}

function hasOwnName(element: ESTree.JSXElement) {
  return element.openingElement.attributes.some(
    (item) =>
      item.type === "JSXAttribute" &&
      item.name.type === "JSXIdentifier" &&
      NAME_ATTRIBUTES.has(item.name.name),
  );
}

/** The element whose `render` prop holds `element`. It passes its props and children on. */
function renderHost(element: ESTree.JSXElement) {
  const container = element.parent;
  if (container.type !== "JSXExpressionContainer") return null;
  const prop = container.parent;
  if (prop.type !== "JSXAttribute" || prop.name.name !== "render") return null;
  const host = prop.parent.parent;
  return host?.type === "JSXElement" ? host : null;
}

function isNamed(element: ESTree.JSXElement): boolean {
  // Spread props may carry the name, and hidden buttons don't need one.
  if (element.openingElement.attributes.some((item) => item.type === "JSXSpreadAttribute")) {
    return true;
  }
  if (attribute(element, "aria-hidden")) return true;
  if (hasOwnName(element) || element.children.some(hasText)) return true;
  const rendered = attribute(element, "render")?.value;
  if (rendered?.type === "JSXExpressionContainer" && rendered.expression.type === "JSXElement") {
    const target = rendered.expression;
    if (hasOwnName(target) || target.children.some(hasText)) return true;
  }
  const host = renderHost(element);
  return host !== null && isNamed(host);
}

export default defineRule({
  meta: {
    type: "problem",
    docs: {
      description: "Require a name for screen readers on icon-only buttons.",
    },
  },
  create(context) {
    return {
      JSXElement(node) {
        if (isIconButton(node) && !isNamed(node)) {
          context.report({ node: node.openingElement, message: MESSAGE });
        }
      },
    };
  },
});
