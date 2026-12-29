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

/** "Move up" and "Move {name} down", but not "Move files up and translations down". */
const MOVE_TEXT = /^Move (?:\{\w+\} )?(?:up|down)$/;

/** What people build a list to drag with. */
const DRAG_PARTS: Record<string, readonly string[]> = {
  "motion/react": ["Reorder", "useDragControls"],
  "framer-motion": ["Reorder", "useDragControls"],
  "@ui-sdk/core": ["createReorder"],
};

const MESSAGE =
  "Use SortableList from components/ui/sortable-list for a list in an order people can change, with SortableHandle and SortableArrows in each row, so it is dragged and moved with the keyboard as every other list.";

/**
 * Reports a list that brings its own way to change its order: the texts of its own up and down
 * buttons, or the parts to drag rows with.
 */
export default defineRule({
  meta: {
    type: "suggestion",
    docs: { description: "Require lists that people put in order to use SortableList." },
  },
  create(context) {
    const report = (node: ESTree.Node) => context.report({ node, message: MESSAGE });
    return {
      Property(node) {
        if (node.key.type !== "Identifier" || node.key.name !== "defaultMessage") return;
        const { value } = node;
        if (value.type !== "Literal" || typeof value.value !== "string") return;
        if (MOVE_TEXT.test(value.value.trim())) report(value);
      },
      ImportDeclaration(node) {
        const parts = DRAG_PARTS[node.source.value];
        if (!parts) return;
        for (const specifier of node.specifiers) {
          if (
            specifier.type === "ImportSpecifier" &&
            specifier.imported.type === "Identifier" &&
            parts.includes(specifier.imported.name)
          ) {
            report(specifier);
          }
        }
      },
    };
  },
});
