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

import { elementName } from "../jsx.ts";

const MESSAGE =
  "Use ListTable or GroupedTable from components/ui/grouped-table for a list of things, so people can sort, resize, move and hide its columns as in every other list. A small table in a dialog or on a settings page is listed in vite.config.ts.";

/**
 * Reports a `Table` for a list of things (it stacks its rows on phones) in a file that writes its own
 * headings. A table built with `TableColumnHead` works like the other lists.
 */
export default defineRule({
  meta: {
    type: "suggestion",
    docs: { description: "Require lists of things to use the shared table." },
  },
  create(context) {
    const lists: ESTree.JSXOpeningElement[] = [];
    let hasOwnHeadings = false;
    let hasSharedHeadings = false;
    return {
      JSXElement(node) {
        const name = elementName(node);
        if (name === "TableHead") hasOwnHeadings = true;
        if (name === "TableColumnHead") hasSharedHeadings = true;
        if (name !== "Table") return;
        const stacks = node.openingElement.attributes.some(
          (attribute) =>
            attribute.type === "JSXAttribute" &&
            attribute.name.type === "JSXIdentifier" &&
            attribute.name.name === "stackBelow",
        );
        if (stacks) lists.push(node.openingElement);
      },
      "Program:exit"() {
        if (!hasOwnHeadings || hasSharedHeadings) return;
        for (const node of lists) context.report({ node, message: MESSAGE });
      },
    };
  },
});
