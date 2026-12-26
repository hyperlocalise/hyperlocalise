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
import type { ESTree } from "@oxlint/plugins";

/** The name of a plain component or tag, such as `Rows`. Nothing for `Motion.div`. */
export function elementName(element: ESTree.JSXElement) {
  const { name } = element.openingElement;
  return name.type === "JSXIdentifier" ? name.name : undefined;
}

/** The value of an attribute written as plain text, such as `"1u"`. */
export function textAttribute(element: ESTree.JSXElement, name: string) {
  for (const attribute of element.openingElement.attributes) {
    if (attribute.type !== "JSXAttribute" || attribute.name.name !== name) continue;
    const { value } = attribute;
    return value?.type === "Literal" && typeof value.value === "string" ? value.value : undefined;
  }
  return undefined;
}

/** The elements an expression can show: `a && <A />`, or both sides of `a ? <A /> : <B />`. */
function shownElements(node: ESTree.Node): ESTree.JSXElement[] {
  switch (node.type) {
    case "JSXElement":
      return [node];
    case "ParenthesizedExpression":
    case "JSXExpressionContainer":
      return shownElements(node.expression);
    case "LogicalExpression":
      return shownElements(node.right);
    case "ConditionalExpression":
      return [...shownElements(node.consequent), ...shownElements(node.alternate)];
    default:
      return [];
  }
}

/** For each child of an element, the elements it can show. Text and other values are left out. */
export function childElements(element: ESTree.JSXElement) {
  return element.children.map(shownElements).filter((shown) => shown.length > 0);
}
