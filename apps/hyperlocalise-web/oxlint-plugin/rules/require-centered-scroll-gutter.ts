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

import { type ClassNames, classNamesOf, hasClass } from "../class-names.ts";

const SCROLLS_VERTICALLY = /(?:^|:)overflow-(?:y-)?auto$/u;
// Both exemptions must be unprefixed: a variant such as lg: leaves every other state
// unprotected.
const RESERVES_GUTTER =
  /^(?:scrollbar-gutter-(?:stable|both)|\[scrollbar-gutter:stable(?:_both-edges)?\])$/u;
const HIDES_SCROLLBAR = /^\[scrollbar-width:none\]$/u;
const CENTERED_BY_MARGIN = /(?:^|:)mx?-auto$/u;
const COLUMN = /(?:^|:)flex-col(?:-reverse)?$/u;
const ALWAYS_COLUMN = /^flex-col(?:-reverse)?$/u;
const ROW = /(?:^|:)flex-row(?:-reverse)?$/u;
const CENTERS_COLUMN_ITEMS = /(?:^|:)(?:items-center(?:-safe)?|place-items-center)$/u;
const CENTERS_ROW_ITEMS =
  /(?:^|:)(?:justify-center(?:-safe)?|\[justify-content:safe_center\]|place-items-center|place-content-center)$/u;

export default defineRule({
  meta: {
    type: "problem",
    docs: {
      description:
        "Require a reserved scrollbar gutter on overflow-auto scrollers that center their content, so it does not shift when the scrollbar appears.",
    },
  },
  create(context) {
    const reported = new Set<ESTree.JSXElement>();

    const report = (scroller: ESTree.JSXElement, { always }: ClassNames) => {
      if (reported.has(scroller)) return;
      if (hasClass(always, RESERVES_GUTTER) || hasClass(always, HIDES_SCROLLBAR)) return;
      reported.add(scroller);
      context.report({
        node: scroller.openingElement,
        message:
          "This scroller centers its content, which shifts sideways when the scrollbar appears. Add scrollbar-gutter-both, or scrollbar-gutter-stable when a sticky bar has to reach the left edge.",
      });
    };

    return {
      JSXElement(node) {
        const classNames = classNamesOf(node);
        const { possible } = classNames;
        if (possible.size === 0) return;

        if (hasClass(possible, SCROLLS_VERTICALLY)) {
          const centersColumn =
            hasClass(possible, COLUMN) && hasClass(possible, CENTERS_COLUMN_ITEMS);
          const centersRow =
            (!hasClass(classNames.always, ALWAYS_COLUMN) || hasClass(possible, ROW)) &&
            hasClass(possible, CENTERS_ROW_ITEMS);
          if (centersColumn || centersRow) report(node, classNames);
        }

        if (!hasClass(possible, CENTERED_BY_MARGIN)) return;
        for (let ancestor: ESTree.Node | null = node.parent; ancestor; ancestor = ancestor.parent) {
          // An element passed as a prop renders wherever that component puts it.
          if (ancestor.type === "JSXAttribute") return;
          if (ancestor.type !== "JSXElement") continue;
          const ancestorClassNames = classNamesOf(ancestor);
          if (!hasClass(ancestorClassNames.possible, SCROLLS_VERTICALLY)) continue;
          report(ancestor, ancestorClassNames);
          return;
        }
      },
    };
  },
});
