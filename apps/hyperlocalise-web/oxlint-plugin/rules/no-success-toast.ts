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

// `toast.error` and `toast.warning` are left out: `useFailureNotice` decides where a failure shows.
const METHODS = new Set(["success", "info", "message", "promise", "loading", "custom"]);

const MESSAGE =
  "Say what happened where people acted: `useDoneMark` beside the control, `useRemovedRow` for a removed row, `useSelectionResult` for selected rows. If that place is gone, disable this rule for the line and say why.";

export default defineRule({
  meta: {
    type: "suggestion",
    docs: {
      description: "Show the result of an action where people acted, not in a toast.",
    },
  },
  create(context) {
    const names = new Set<string>();
    return {
      ImportDeclaration(node) {
        if (node.source.value !== "sonner") return;
        for (const specifier of node.specifiers) {
          if (
            specifier.type === "ImportSpecifier" &&
            specifier.imported.type === "Identifier" &&
            specifier.imported.name === "toast"
          )
            names.add(specifier.local.name);
        }
      },
      CallExpression(node) {
        const { callee } = node;
        const isToast =
          callee.type === "Identifier"
            ? names.has(callee.name)
            : callee.type === "MemberExpression" &&
              callee.object.type === "Identifier" &&
              names.has(callee.object.name) &&
              callee.property.type === "Identifier" &&
              METHODS.has(callee.property.name);
        if (isToast) context.report({ node, message: MESSAGE });
      },
    };
  },
});
