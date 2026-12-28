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

const MESSAGE =
  "A faded field is hard to read. Put it in ViewOnlyFields, which shows its value as plain text to people who may not change it, and say who can in a LockedNote.";

/** The fields that `ViewOnlyFields` turns into plain values. */
const FIELD =
  /^(?:Input|Textarea|Select|SelectTrigger|Switch|Checkbox|DateInput|TimeInput|PropertyMenu|OptionInput|OptionText|OptionSelect|OptionMultiSelect|OptionCheckbox)$/;
/** Whether this person may change something, such as `canManage` or `editable`. */
const MAY_CHANGE = /^(?:can(?:Manage|Edit|Update|Change|Write|Configure)\w*|(?:is)?[eE]ditable)$/;
const MAY_NOT_CHANGE = /^(?:(?:is)?(?:viewOnly|ViewOnly|readOnly|ReadOnly))$/;

type Node = { type: string; [key: string]: unknown };

function nameOf(node: Node): string {
  if (node.type === "Identifier") return node.name as string;
  if (node.type === "MemberExpression") return nameOf(node.property as Node);
  if (node.type === "ChainExpression") return nameOf(node.expression as Node);
  return "";
}

/** Whether being off depends on who is looking: `!canManage || pending`. */
function dependsOnRole(node: Node): boolean {
  switch (node.type) {
    case "UnaryExpression":
      return node.operator === "!" && MAY_CHANGE.test(nameOf(node.argument as Node));
    case "LogicalExpression":
      return dependsOnRole(node.left as Node) || dependsOnRole(node.right as Node);
    default:
      return MAY_NOT_CHANGE.test(nameOf(node));
  }
}

export default defineRule({
  meta: {
    type: "problem",
    docs: { description: "Fields that a person may not change are plain values, not faded." },
  },
  create(context) {
    return {
      JSXOpeningElement(node) {
        if (node.name.type !== "JSXIdentifier" || !FIELD.test(node.name.name)) return;
        for (const attribute of node.attributes) {
          if (
            attribute.type === "JSXAttribute" &&
            attribute.name.name === "disabled" &&
            attribute.value?.type === "JSXExpressionContainer" &&
            dependsOnRole(attribute.value.expression as unknown as Node)
          ) {
            context.report({ node: attribute, message: MESSAGE });
          }
        }
      },
    };
  },
});
