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

const REST =
  "Send `baseVersion` and `baseSourceText`: the translation and the source this person was shown. Without them the save silently replaces what someone else changed in between.";
const LIVE =
  "Send `baseSourceText`, the source this person translated, or a translation of the old source is saved as if it were for the new one.";
const GROUP =
  "Send `base`, the texts this person was shown for these strings, or the save silently replaces others.";

function propertyName({ key, computed }: ESTree.ObjectProperty | ESTree.ObjectMethodProperty) {
  if (!computed && key.type === "Identifier") return key.name;
  return key.type === "Literal" ? String(key.value) : undefined;
}

function property(object: ESTree.ObjectExpression, name: string) {
  for (const item of object.properties) {
    if (item.type === "Property" && propertyName(item) === name) return item;
  }
  return undefined;
}

/** The objects that `...(known ? { base } : {})` can add. Undefined for a spread it can't see into. */
function spreadObjects(node: ESTree.Expression): ESTree.ObjectExpression[] | undefined {
  if (node.type === "ObjectExpression") return [node];
  if (node.type !== "ConditionalExpression") return undefined;
  const branches = [spreadObjects(node.consequent), spreadObjects(node.alternate)];
  return branches.includes(undefined) ? undefined : branches.flatMap((branch) => branch ?? []);
}

/** Whether the object names it, or has a spread that may. */
function mayHave(object: ESTree.ObjectExpression, name: string): boolean {
  if (property(object, name)) return true;
  return object.properties.some((item) => {
    if (item.type !== "SpreadElement") return false;
    const objects = spreadObjects(item.argument);
    return !objects || objects.some((nested) => mayHave(nested, name));
  });
}

/** `client.cat.saveTranslation(…)` */
function isRestSave({ callee }: ESTree.CallExpression) {
  if (callee.type !== "MemberExpression" || callee.computed) return false;
  if (callee.property.type !== "Identifier" || callee.property.name !== "saveTranslation") {
    return false;
  }
  const { object } = callee;
  return (
    object.type === "MemberExpression" &&
    object.property.type === "Identifier" &&
    object.property.name === "cat"
  );
}

export default defineRule({
  meta: {
    type: "problem",
    docs: {
      description: "Require every save of a translation to say what the person was shown.",
    },
  },
  create(context) {
    return {
      CallExpression(node) {
        const body = node.arguments[2];
        if (!isRestSave(node) || body?.type !== "ObjectExpression") return;
        if (mayHave(body, "baseVersion") && mayHave(body, "baseSourceText")) return;
        context.report({ node: body, message: REST });
      },
      ObjectExpression(node) {
        const kind = property(node, "case")?.value;
        if (kind?.type !== "Literal" || kind.value !== "saveTranslation") return;
        const value = property(node, "value")?.value;
        if (value?.type !== "ObjectExpression") return;
        if (!mayHave(value, "baseSourceText")) context.report({ node: value, message: LIVE });
        const group = property(value, "group")?.value;
        if (group?.type === "ObjectExpression" && !mayHave(group, "base")) {
          context.report({ node: group, message: GROUP });
        }
      },
    };
  },
});
