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

const FIELDS = new Set([
  "Checkbox",
  "ComboboxChipsInput",
  "ComboboxInput",
  "DateInput",
  "Input",
  "InputGroupInput",
  "InputGroupTextarea",
  "PasswordInput",
  "SelectTrigger",
  "Switch",
  "Textarea",
  "TimeInput",
  "input",
  "select",
  "textarea",
]);
// An `id` is there for a label's htmlFor. A decorative checkbox belongs to a control with a name,
// and a hidden file input is opened by a button.
const NAME_ATTRIBUTES = new Set([
  "aria-label",
  "aria-labelledby",
  "aria-hidden",
  "decorative",
  "hidden",
  "id",
]);
// Field, FieldLabel, Label, and components built on them such as FilterField.
const LABELS = /(?:Field|Label)$|^label$/u;
const TYPES_WITHOUT_NAME = new Set(["hidden"]);

const MESSAGE =
  "Screen readers can't say what this field is for. Put it in a Field with a FieldLabel, or give it an aria-label with a translated message. A placeholder is not a name.";

function isNamed(element: ESTree.JSXOpeningElement) {
  return element.attributes.some((item) => {
    // Spread props may carry the name.
    if (item.type === "JSXSpreadAttribute") return true;
    if (item.name.type !== "JSXIdentifier") return false;
    if (NAME_ATTRIBUTES.has(item.name.name)) return true;
    return (
      item.name.name === "type" &&
      item.value?.type === "Literal" &&
      typeof item.value.value === "string" &&
      TYPES_WITHOUT_NAME.has(item.value.value)
    );
  });
}

/** Whether a label or Field is around `node`, or another element renders it and may name it. */
function isLabelledFromOutside(node: ESTree.Node) {
  for (let parent = node.parent; parent; parent = parent.parent) {
    if (parent.type === "JSXAttribute" && parent.name.name === "render") return true;
    if (parent.type !== "JSXElement") continue;
    const { name } = parent.openingElement;
    if (name.type === "JSXIdentifier" && LABELS.test(name.name)) return true;
  }
  return false;
}

export default defineRule({
  meta: {
    type: "problem",
    docs: {
      description: "Require a name for screen readers on form fields.",
    },
  },
  create(context) {
    return {
      JSXOpeningElement(node) {
        if (node.name.type !== "JSXIdentifier" || !FIELDS.has(node.name.name)) return;
        if (isNamed(node) || isLabelledFromOutside(node.parent)) return;
        context.report({ node, message: MESSAGE });
      },
    };
  },
});
