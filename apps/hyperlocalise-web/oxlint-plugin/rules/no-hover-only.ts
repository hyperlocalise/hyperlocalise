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

const HIDDEN = /^(?:opacity-0|invisible)$/u;
const SHOWN_ON_HOVER = /^(?:group-|peer-)?hover(?:\/[\w-]+)?:(?:opacity-(?:[1-9]\d*)|visible)$/u;
const SHOWN_ON_TOUCH = /pointer-coarse:|\[@media\(hover:none\)\]:|max-(?:sm|md|lg):/u;

const MESSAGE =
  "Fingers can't hover, so nobody can find this on a phone. Add pointer-coarse:opacity-100, or use revealOnHover on Button and Checkbox.";

/** Reports classes that hide something until a mouse is over it, and never show it on touch screens. */
export default defineRule({
  meta: {
    type: "problem",
    docs: { description: "Require what appears on hover to be visible on touch screens." },
  },
  create(context) {
    function check(node: ESTree.Node, text: string) {
      if (!text.includes("hover") || SHOWN_ON_TOUCH.test(text)) return;
      const classes = text.split(/\s+/u);
      // A tint or a hint. It can't be pressed, so nothing is lost.
      if (classes.includes("pointer-events-none")) return;
      if (
        classes.some((name) => HIDDEN.test(name)) &&
        classes.some((name) => SHOWN_ON_HOVER.test(name))
      )
        context.report({ node, message: MESSAGE });
    }
    return {
      Literal(node) {
        if (typeof node.value === "string") check(node, node.value);
      },
      TemplateElement(node) {
        check(node, node.value.cooked ?? "");
      },
    };
  },
});
