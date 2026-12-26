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

/** A line at its start, or a place over the page: what makes an `aside` a panel beside something. */
const PANEL = /(?:^|[\s"'`:])(?:border-s|fixed|absolute)(?=$|[\s"'`])/u;

const MESSAGE =
  "Use SidePanel from components/ui/side-panel. It slides over the page where there is no room beside it, so it never lands under a list on a phone.";

/** Reports an `aside` that is placed beside or over the page by its own classes. */
export default defineRule({
  meta: {
    type: "problem",
    docs: { description: "Require SidePanel for panels beside a page." },
  },
  create(context) {
    return {
      JSXOpeningElement(node: ESTree.JSXOpeningElement) {
        if (node.name.type !== "JSXIdentifier" || node.name.name !== "aside") return;
        const className = node.attributes.find(
          (attribute) =>
            attribute.type === "JSXAttribute" &&
            attribute.name.type === "JSXIdentifier" &&
            attribute.name.name === "className",
        );
        if (className && PANEL.test(context.sourceCode.getText(className)))
          context.report({ node, message: MESSAGE });
      },
    };
  },
});
