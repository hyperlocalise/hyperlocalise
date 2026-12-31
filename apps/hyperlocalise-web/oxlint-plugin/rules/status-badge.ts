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

const STATUS_WORD = `This word is a status, so it has a circle. ${USE}. Where it is a kind of thing or a requirement, a disable comment says so.`;

const STATUS_NAME = /status|state$/i;

/** Messages that say how far something is, such as `messages.approved`. */
const STATUS_MESSAGE =
  /^(?:active|approved|archived|completed?|connected|disabled|disconnected|done|draft|enabled|expired|failed|inactive|inReview|live|needsReview|paused|pending|published|queued|rejected|resolved|revoked|running|translated|unpublished|untranslated)$/;

/** `messages.approved` in `{...messages.approved}` or `intl.formatMessage(messages.approved)`. */
function isStatusMessage(node: ESTree.Node | undefined): boolean {
  return (
    node?.type === "MemberExpression" &&
    node.property.type === "Identifier" &&
    STATUS_MESSAGE.test(node.property.name)
  );
}

/** Whether a child of a badge is a message that names a status. */
function saysStatus(child: ESTree.JSXChild): boolean {
  if (child.type === "JSXElement") {
    const { name, attributes } = child.openingElement;
    return (
      name.type === "JSXIdentifier" &&
      name.name === "FormattedMessage" &&
      attributes.some(
        (attribute) =>
          attribute.type === "JSXSpreadAttribute" && isStatusMessage(attribute.argument),
      )
    );
  }
  return (
    child.type === "JSXExpressionContainer" &&
    child.expression.type === "CallExpression" &&
    child.expression.callee.type === "MemberExpression" &&
    child.expression.callee.property.type === "Identifier" &&
    child.expression.callee.property.name === "formatMessage" &&
    isStatusMessage(child.expression.arguments[0])
  );
}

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
        if (node.parent.type === "JSXElement" && node.parent.children.some(saysStatus)) {
          context.report({ node, message: STATUS_WORD });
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
