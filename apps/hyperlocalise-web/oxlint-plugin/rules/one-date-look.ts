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

const METHODS = new Set(["formatDate", "formatTime", "formatRelativeTime"]);
const COMPONENTS = new Set(["FormattedDate", "FormattedTime", "FormattedRelativeTime"]);
/** The parts of a date that no shared function writes: the name of a month, a year or a weekday. */
const NAME_PARTS = new Set(["month", "year", "weekday", "timeZone"]);

const MESSAGE =
  "Write dates and times with RelativeTime, ExactTime or DueDate, or for text with the functions in lib/time-zone/format-timestamp. The same moment then reads the same on every screen.";

/** Whether the options ask for a weekday, or for a month or a year without its day. */
function isNameOfPart(options: ESTree.Node | undefined) {
  if (options?.type !== "ObjectExpression") return false;
  const keys = options.properties.map((property) =>
    property.type === "Property" && property.key.type === "Identifier" ? property.key.name : "",
  );
  if (keys.includes("weekday")) return true;
  return keys.length > 0 && keys.every((key) => NAME_PARTS.has(key));
}

/** Reports dates and times that a feature formats with options of its own. */
export default defineRule({
  meta: {
    type: "suggestion",
    docs: { description: "Require the shared functions and components for dates and times." },
  },
  create(context) {
    return {
      CallExpression(node) {
        const { callee } = node;
        if (callee.type !== "MemberExpression" || callee.computed) return;
        if (callee.property.type !== "Identifier" || !METHODS.has(callee.property.name)) return;
        if (isNameOfPart(node.arguments[1])) return;
        context.report({ node, message: MESSAGE });
      },
      JSXOpeningElement(node) {
        if (node.name.type === "JSXIdentifier" && COMPONENTS.has(node.name.name)) {
          context.report({ node, message: MESSAGE });
        }
      },
    };
  },
});
