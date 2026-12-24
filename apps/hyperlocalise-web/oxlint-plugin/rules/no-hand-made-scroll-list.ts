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

import { classNamesOf, hasClass } from "../class-names.ts";
import { elementName } from "../jsx.ts";

// Any variant counts, such as max-lg:max-h-[50dvh]: the text is cut off there too.
const LIMITS_HEIGHT = /^(?:[\w-]+:)*max-h-(?!none$)/u;
const SCROLLS_VERTICALLY = /^(?:[\w-]+:)*overflow-(?:y-)?(?:auto|scroll)$/u;
// The blur would sit on code, and on the cursor in a text field.
const CODE_OR_TEXT_FIELD = /^(?:font-mono|resize(?:-[xy])?)$/u;
const CODE_OR_TEXT_FIELD_ELEMENTS = new Set(["pre", "code", "textarea", "Textarea"]);

export default defineRule({
  meta: {
    type: "suggestion",
    docs: {
      description: "Disallow scrolling lists made by hand from a height limit and overflow-auto.",
    },
  },
  create(context) {
    return {
      JSXElement(node) {
        if (CODE_OR_TEXT_FIELD_ELEMENTS.has(elementName(node) ?? "")) return;
        const { possible } = classNamesOf(node);
        if (!hasClass(possible, LIMITS_HEIGHT) || !hasClass(possible, SCROLLS_VERTICALLY)) return;
        if (hasClass(possible, CODE_OR_TEXT_FIELD)) return;
        context.report({
          node: node.openingElement,
          message:
            "Use ScrollArea, or maxHeight on List, so the edge blurs while there is more to read. A list that is cut off without it looks finished.",
        });
      },
    };
  },
});
