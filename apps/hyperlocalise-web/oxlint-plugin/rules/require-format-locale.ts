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

const LOCALE_METHODS = new Set(["toLocaleString", "toLocaleDateString", "toLocaleTimeString"]);
const INTL_FORMATTERS = new Set([
  "DateTimeFormat",
  "DisplayNames",
  "DurationFormat",
  "ListFormat",
  "NumberFormat",
  "PluralRules",
  "RelativeTimeFormat",
]);

const MESSAGE =
  "Without a locale this follows the browser's or server's language, not the app's. Use intl.formatNumber or intl.formatDate, or pass intl.locale.";

function memberName(node: ESTree.Node) {
  return node.type === "MemberExpression" && !node.computed && node.property.type === "Identifier"
    ? node.property.name
    : null;
}

function isIntlFormatter(callee: ESTree.Node) {
  return (
    callee.type === "MemberExpression" &&
    callee.object.type === "Identifier" &&
    callee.object.name === "Intl" &&
    INTL_FORMATTERS.has(memberName(callee) ?? "")
  );
}

function isMissingLocale(argument: ESTree.Node | undefined) {
  return (
    !argument ||
    (argument.type === "Identifier" && argument.name === "undefined") ||
    (argument.type === "ArrayExpression" && argument.elements.length === 0)
  );
}

export default defineRule({
  meta: {
    type: "problem",
    docs: {
      description: "Require a locale when formatting numbers and dates.",
    },
  },
  create(context) {
    function check(node: ESTree.CallExpression | ESTree.NewExpression) {
      if (!isMissingLocale(node.arguments[0])) return;
      // `Intl.DateTimeFormat().resolvedOptions()` reads the device's time zone. It shows no text.
      if (memberName(node.parent) === "resolvedOptions") return;
      context.report({ node, message: MESSAGE });
    }

    return {
      CallExpression(node) {
        if (LOCALE_METHODS.has(memberName(node.callee) ?? "") || isIntlFormatter(node.callee)) {
          check(node);
        }
      },
      NewExpression(node) {
        if (isIntlFormatter(node.callee)) check(node);
      },
    };
  },
});
