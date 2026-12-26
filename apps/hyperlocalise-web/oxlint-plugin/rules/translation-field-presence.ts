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
import { defineRule, type ESTree, type SourceCode } from "@oxlint/plugins";

const FIELDS = new Set(["ContentEditorTargetEditor", "ContentEditorPluralFormsGate"]);
const FRAME = "ContentEditorPresenceField";

const MESSAGE =
  "Put this translation field in a `ContentEditorPresenceField`. Without it nobody sees that someone else is writing there, and a save that was refused says nothing.";

/** In the frame, or in a variable that is shown in it, such as `const field = <ContentEditorTargetEditor />`. */
function isInFrame(node: ESTree.Node, variablesOf: SourceCode["getDeclaredVariables"]): boolean {
  for (let parent = node.parent; parent; parent = parent.parent) {
    if (parent.type === "JSXElement") {
      const { name } = parent.openingElement;
      if (name.type === "JSXIdentifier" && name.name === FRAME) return true;
    }
    if (parent.type !== "VariableDeclarator") continue;
    return variablesOf(parent).some(({ references }) =>
      references.some(({ identifier, init }) => !init && isInFrame(identifier, variablesOf)),
    );
  }
  return false;
}

export default defineRule({
  meta: {
    type: "problem",
    docs: {
      description: "Require the frame that says who else is in a translation field.",
    },
  },
  create(context) {
    return {
      JSXOpeningElement(node) {
        if (node.name.type !== "JSXIdentifier" || !FIELDS.has(node.name.name)) return;
        // A field that takes its props whole is drawn for a caller, which has the frame.
        if (node.attributes.some((item) => item.type === "JSXSpreadAttribute")) return;
        const { getDeclaredVariables } = context.sourceCode;
        if (!isInFrame(node.parent, getDeclaredVariables))
          context.report({ node, message: MESSAGE });
      },
    };
  },
});
