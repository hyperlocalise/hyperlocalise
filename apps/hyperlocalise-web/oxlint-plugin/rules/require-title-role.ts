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

const TYPOGRAPHY = /(?:^|\/)components\/ui\/typography$/u;
const OLD_HEADING = /^TypographyH[1-4]$/u;

export default defineRule({
  meta: {
    type: "problem",
    docs: {
      description: "Require titles in the app to take their size and weight from a typographyRole.",
    },
  },
  create(context) {
    return {
      JSXAttribute(node) {
        if (node.name.name !== "size" && node.name.name !== "weight") return;
        if (node.parent?.type !== "JSXOpeningElement") return;
        const element = node.parent.name;
        if (element.type !== "JSXIdentifier" || element.name !== "Title") return;
        context.report({
          node,
          message: `Leave out ${node.name.name}, and let the typographyRole set how the title looks. DESIGN.md says which role to pick.`,
        });
      },
      ImportDeclaration(node) {
        if (!TYPOGRAPHY.test(node.source.value)) return;
        for (const specifier of node.specifiers) {
          if (specifier.type !== "ImportSpecifier") continue;
          const { imported } = specifier;
          const name = imported.type === "Identifier" ? imported.name : imported.value;
          if (!OLD_HEADING.test(name)) continue;
          context.report({
            node: specifier,
            message: `${name} has the size of a marketing page. Use Title with a typographyRole, or PageHeader or Section, which set it for you. DESIGN.md says which role to pick.`,
          });
        }
      },
    };
  },
});
