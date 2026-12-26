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

const COMPONENT = "@/components/ui/language";

/** Props and variables that hold one language code, such as `targetLocale` or `job.locale`. */
const ONE_LOCALE = /^(?:.*L|l)ocale(?:Id)?$/;
/** And the ones that hold several, such as `failedLocales`. */
const SEVERAL_LOCALES = /(?:^l|L)ocales$|(?:^l|L)ocaleIds$/;
/** Such as `formatLocaleDisplayName`, `getLocaleLabel` or a file's own `languageName`. */
const NAME_FORMATTER =
  /^(?:format|get)Locale(?:DisplayName|OptionLabel|Label)$|^(?:locale|language)Name$/;

type Node = { type: string; [key: string]: unknown };

/** The last name in `locale` or `job.payload.locale`. */
function lastName(node: Node): string | null {
  if (node.type === "Identifier") return node.name as string;
  if (node.type === "ChainExpression") return lastName(node.expression as Node);
  if (node.type === "MemberExpression" && !node.computed) {
    // `errors.sourceLocale` is what is wrong with the field, not a language.
    return lastName(node.object as Node) === "errors" ? null : lastName(node.property as Node);
  }
  return null;
}

export default defineRule({
  meta: {
    type: "problem",
    docs: {
      description: "A language is shown with its flag, through the Language component.",
    },
  },
  create(context) {
    return {
      ImportSpecifier(node) {
        const { imported } = node;
        const name = imported.type === "Identifier" ? imported.name : imported.value;
        if (name === "getLocaleFlagEmoji") {
          context.report({
            node,
            message: `Flags come from one place. Use Language, LanguageList or LanguageFlag from ${COMPONENT}.`,
          });
        }
      },
      JSXExpressionContainer(node) {
        const parent = node.parent.type;
        if (parent !== "JSXElement" && parent !== "JSXFragment") return;
        let expression = node.expression as unknown as Node;
        // `{job.targetLocale ?? <NoValue />}` shows the code when there is one.
        if (expression.type === "LogicalExpression" && expression.operator !== "&&") {
          expression = expression.left as Node;
        }
        const component =
          node.parent.type === "JSXElement" ? node.parent.openingElement.name : null;
        // A chip takes only text, and has the flag in its `icon`.
        if (component?.type === "JSXIdentifier" && component.name === "RemovableChip") return;
        const name = lastName(expression);
        const callee =
          expression.type === "CallExpression" ? lastName(expression.callee as Node) : null;
        if ((name && ONE_LOCALE.test(name)) || (callee && NAME_FORMATTER.test(callee))) {
          context.report({
            node,
            message: `A language on its own has no color cue. Show it with Language from ${COMPONENT}.`,
          });
        }
      },
      Property(node) {
        const { key, value } = node as unknown as { key: Node; value: Node };
        const name = lastName(value);
        const attribute = node.parent.parent?.parent;
        if (
          name &&
          ONE_LOCALE.test(name) &&
          attribute?.type === "JSXAttribute" &&
          attribute.name.name === "values" &&
          attribute.parent.type === "JSXOpeningElement" &&
          attribute.parent.name.type === "JSXIdentifier" &&
          attribute.parent.name.name === "FormattedMessage"
        ) {
          context.report({
            node,
            message: `A bare code inside a message has no color cue. Pass Language from ${COMPONENT} as the value.`,
          });
        }
        if (!node.computed && lastName(key) === "label" && name && ONE_LOCALE.test(name)) {
          context.report({
            node,
            message: `A code alone is hard to pick from a list. Use formatLocaleOptionLabel as the label, and show Language from ${COMPONENT}.`,
          });
        }
      },
      CallExpression(node) {
        const callee = node.callee as unknown as Node;
        const [list] = node.arguments;
        const listed = list ? lastName(list as unknown as Node) : null;
        if (lastName(callee) === "formatList" && listed && SEVERAL_LOCALES.test(listed)) {
          context.report({
            node,
            message: `Codes in a row are hard to tell apart. Show LanguageList from ${COMPONENT}, or formatLocaleNameList where only text fits.`,
          });
        }
        if (callee.type !== "MemberExpression" || lastName(callee) !== "join") return;
        const name = lastName(callee.object as Node);
        const [separator] = node.arguments;
        if (
          name &&
          SEVERAL_LOCALES.test(name) &&
          separator?.type === "Literal" &&
          separator.value === ", "
        ) {
          context.report({
            node,
            message: `Codes in a row are hard to tell apart. Show LanguageList from ${COMPONENT}, or formatLocaleNameList where only text fits.`,
          });
        }
      },
    };
  },
});
