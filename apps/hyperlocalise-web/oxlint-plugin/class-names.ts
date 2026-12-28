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

type ExpressionWrapper =
  | ESTree.ChainExpression
  | ESTree.ParenthesizedExpression
  | ESTree.TSNonNullExpression
  | ESTree.TSAsExpression
  | ESTree.TSTypeAssertion;

const asNode = (node: unknown): ESTree.Node | undefined =>
  typeof node === "object" && node !== null && "type" in node && typeof node.type === "string"
    ? (node as ESTree.Node)
    : undefined;

const isWrapper = (node: ESTree.Node): node is ExpressionWrapper =>
  node.type === "ChainExpression" ||
  node.type === "ParenthesizedExpression" ||
  node.type === "TSNonNullExpression" ||
  node.type === "TSAsExpression" ||
  node.type === "TSTypeAssertion";

/** The expression inside `(x)`, `x!`, `x as T` and `a?.b` wrappers. */
function unwrapExpression(node: unknown): ESTree.Node | undefined {
  let current = asNode(node);
  while (current && isWrapper(current)) current = asNode(current.expression);
  return current;
}

/** `always` leaves out classes that depend on a condition. */
export interface ClassNames {
  readonly possible: Set<string>;
  readonly always: Set<string>;
}

function collectClassNames(node: unknown, classNames: ClassNames, always: boolean) {
  const value = unwrapExpression(node);
  if (!value) return;

  const addAll = (text: string | null) => {
    for (const className of text?.split(/\s+/u) ?? []) {
      if (!className) continue;
      classNames.possible.add(className);
      if (always) classNames.always.add(className);
    }
  };

  switch (value.type) {
    case "Literal":
      if (typeof value.value === "string") addAll(value.value);
      return;
    case "TemplateLiteral":
      value.quasis.forEach((quasi, index) => {
        // A token touching an interpolation is only part of a class name, such as `${prefix}x`.
        const tokens = (quasi.value.cooked ?? "").split(/\s+/u);
        if (index > 0) tokens.shift();
        if (!quasi.tail) tokens.pop();
        addAll(tokens.join(" "));
      });
      for (const nested of value.expressions) collectClassNames(nested, classNames, always);
      return;
    case "JSXExpressionContainer":
      collectClassNames(value.expression, classNames, always);
      return;
    case "ConditionalExpression":
      collectClassNames(value.consequent, classNames, false);
      collectClassNames(value.alternate, classNames, false);
      return;
    case "LogicalExpression":
      collectClassNames(value.left, classNames, false);
      collectClassNames(value.right, classNames, false);
      return;
    case "ArrayExpression":
      for (const element of value.elements) collectClassNames(element, classNames, always);
      return;
    case "CallExpression":
      for (const argument of value.arguments) collectClassNames(argument, classNames, always);
      return;
  }
}

export function classNamesOf(element: ESTree.JSXElement): ClassNames {
  const classNames: ClassNames = { possible: new Set(), always: new Set() };
  for (const attribute of element.openingElement.attributes) {
    if (
      attribute.type === "JSXAttribute" &&
      attribute.name.type === "JSXIdentifier" &&
      attribute.name.name === "className"
    ) {
      collectClassNames(attribute.value, classNames, true);
    }
  }
  return classNames;
}

export const hasClass = (classNames: ReadonlySet<string>, pattern: RegExp) =>
  [...classNames].some((className) => pattern.test(className));
