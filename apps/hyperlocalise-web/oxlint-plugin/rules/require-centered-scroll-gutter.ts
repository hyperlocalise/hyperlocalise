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

const SCROLLS_VERTICALLY = /(?:^|:)overflow-(?:y-)?auto$/u;
// Both exemptions must be unprefixed: a variant such as lg: leaves every other state
// unprotected.
const RESERVES_GUTTER =
  /^(?:scrollbar-gutter-(?:stable|both)|\[scrollbar-gutter:stable(?:_both-edges)?\])$/u;
const HIDES_SCROLLBAR = /^\[scrollbar-width:none\]$/u;
const CENTERED_BY_MARGIN = /(?:^|:)mx?-auto$/u;
const COLUMN = /(?:^|:)flex-col(?:-reverse)?$/u;
const ALWAYS_COLUMN = /^flex-col(?:-reverse)?$/u;
const ROW = /(?:^|:)flex-row(?:-reverse)?$/u;
const CENTERS_COLUMN_ITEMS = /(?:^|:)(?:items-center(?:-safe)?|place-items-center)$/u;
const CENTERS_ROW_ITEMS =
  /(?:^|:)(?:justify-center(?:-safe)?|\[justify-content:safe_center\]|place-items-center|place-content-center)$/u;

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

interface ClassNames {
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

function classNamesOf(element: ESTree.JSXElement): ClassNames {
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

const hasClass = (classNames: ReadonlySet<string>, pattern: RegExp) =>
  [...classNames].some((className) => pattern.test(className));

export default defineRule({
  meta: {
    type: "problem",
    docs: {
      description:
        "Require a reserved scrollbar gutter on overflow-auto scrollers that center their content, so it does not shift when the scrollbar appears.",
    },
  },
  create(context) {
    const reported = new Set<ESTree.JSXElement>();

    const report = (scroller: ESTree.JSXElement, { always }: ClassNames) => {
      if (reported.has(scroller)) return;
      if (hasClass(always, RESERVES_GUTTER) || hasClass(always, HIDES_SCROLLBAR)) return;
      reported.add(scroller);
      context.report({
        node: scroller.openingElement,
        message:
          "This scroller centers its content, which shifts sideways when the scrollbar appears. Add scrollbar-gutter-both, or scrollbar-gutter-stable when a sticky bar has to reach the left edge.",
      });
    };

    return {
      JSXElement(node) {
        const classNames = classNamesOf(node);
        const { possible } = classNames;
        if (possible.size === 0) return;

        if (hasClass(possible, SCROLLS_VERTICALLY)) {
          const centersColumn =
            hasClass(possible, COLUMN) && hasClass(possible, CENTERS_COLUMN_ITEMS);
          const centersRow =
            (!hasClass(classNames.always, ALWAYS_COLUMN) || hasClass(possible, ROW)) &&
            hasClass(possible, CENTERS_ROW_ITEMS);
          if (centersColumn || centersRow) report(node, classNames);
        }

        if (!hasClass(possible, CENTERED_BY_MARGIN)) return;
        for (let ancestor: ESTree.Node | null = node.parent; ancestor; ancestor = ancestor.parent) {
          // An element passed as a prop renders wherever that component puts it.
          if (ancestor.type === "JSXAttribute") return;
          if (ancestor.type !== "JSXElement") continue;
          const ancestorClassNames = classNamesOf(ancestor);
          if (!hasClass(ancestorClassNames.possible, SCROLLS_VERTICALLY)) continue;
          report(ancestor, ancestorClassNames);
          return;
        }
      },
    };
  },
});
