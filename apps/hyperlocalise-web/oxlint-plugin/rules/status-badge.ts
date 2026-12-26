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
import type { ESTree } from "@oxlint/plugins";

const USE = "Use StatusBadge from @/components/ui/status-badge";

const STATUS_COLOR = `A status has the same color and circle everywhere. ${USE}, and say what the status means, such as status="waiting".`;
const SOLID = `Badges are pale. ${USE} for a status, or give this Badge appearance="muted".`;

const STATUS_NAME = /status|state$/i;

/** Whether an expression reads something named after a status, such as `run.status`. */
function readsStatus(node: ESTree.Node): boolean {
  switch (node.type) {
    case "Identifier":
      return STATUS_NAME.test(node.name);
    case "MemberExpression":
      return readsStatus(node.object) || readsStatus(node.property);
    case "CallExpression":
      return readsStatus(node.callee) || node.arguments.some(readsStatus);
    case "ConditionalExpression":
      return [node.test, node.consequent, node.alternate].some(readsStatus);
    case "BinaryExpression":
    case "LogicalExpression":
      return readsStatus(node.left) || readsStatus(node.right);
    case "ChainExpression":
    case "ParenthesizedExpression":
    case "JSXExpressionContainer":
    case "TSAsExpression":
    case "TSNonNullExpression":
      return readsStatus(node.expression);
    default:
      return false;
  }
}

export default defineRule({
  meta: {
    type: "problem",
    docs: { description: "Statuses are StatusBadge, and no badge is a solid color." },
  },
  create(context) {
    return {
      JSXOpeningElement(node) {
        if (node.name.type !== "JSXIdentifier" || node.name.name !== "Badge") return;
        const values = new Map<string, ESTree.JSXAttribute["value"]>();
        for (const attribute of node.attributes) {
          // A spread can hold any of the props, so there is nothing to say for sure.
          if (attribute.type !== "JSXAttribute") return;
          if (attribute.name.type === "JSXIdentifier") {
            values.set(attribute.name.name, attribute.value);
          }
        }
        const colors = [values.get("intent"), values.get("variant")];
        if (colors.some((value) => value && readsStatus(value))) {
          context.report({ node, message: STATUS_COLOR });
          return;
        }
        const variant = values.get("variant");
        const isSolid =
          !values.has("appearance") &&
          (values.has("intent") ||
            !variant ||
            (variant.type === "Literal" &&
              (variant.value === "default" || variant.value === "success")));
        if (isSolid) context.report({ node, message: SOLID });
      },
    };
  },
});
