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
  "Dialogs share a few shapes. Use FormDialog to ask for something, ConfirmDialog for a question or DeleteDialog to delete. If none fits, turn this rule off here and say why.";

export default defineRule({
  meta: {
    type: "problem",
    docs: { description: "Dialogs are built from the shared shapes, not from their parts." },
  },
  create(context) {
    /** What this file calls the content of a dialog from components/ui. */
    const contents = new Set<string>();
    return {
      ImportDeclaration(node) {
        if (!/(?:^|\/)ui\/(?:alert-)?dialog$/.test(node.source.value)) return;
        for (const specifier of node.specifiers) {
          if (
            specifier.type === "ImportSpecifier" &&
            specifier.imported.type === "Identifier" &&
            /^(?:Alert)?DialogContent$/.test(specifier.imported.name)
          ) {
            contents.add(specifier.local.name);
          }
        }
      },
      JSXOpeningElement(node) {
        if (node.name.type === "JSXIdentifier" && contents.has(node.name.name)) {
          context.report({ node, message: MESSAGE });
        }
      },
    };
  },
});
