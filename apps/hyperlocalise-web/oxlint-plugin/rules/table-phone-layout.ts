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

import { elementName } from "../jsx.ts";

const PHONE_LAYOUTS = new Set(["stackBelow", "stickyFirstColumn"]);

const MESSAGE =
  "Say what this table does on a phone. stackBelow turns each row into a card, for lists of things. stickyFirstColumn keeps the columns, for numbers to compare.";

/** Reports a `Table` that would only be cut off on a phone. */
export default defineRule({
  meta: {
    type: "problem",
    docs: { description: "Require Table to have a layout for phones." },
  },
  create(context) {
    return {
      JSXElement(node) {
        if (elementName(node) !== "Table") return;
        const { attributes } = node.openingElement;
        const hasLayout = attributes.some(
          (attribute) =>
            attribute.type === "JSXSpreadAttribute" ||
            (attribute.name.type === "JSXIdentifier" && PHONE_LAYOUTS.has(attribute.name.name)),
        );
        if (!hasLayout) context.report({ node: node.openingElement, message: MESSAGE });
      },
    };
  },
});
