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

/** What is left on a 375px phone beside the page padding and a card's own padding. */
const WIDEST = 320;
const WIDTH = /^(?:min-)?w-(?:\[([\d.]+)(px|rem)\]|(\d+))$/u;
const SHRINKS = /^max-w-(?:full|\[(?:100%|calc\(100)[^\]]*\])$/u;

function pixelsOf(className: string) {
  const [, length, unit, step] = WIDTH.exec(className) ?? [];
  if (step) return Number(step) * 4;
  return Number(length ?? 0) * (unit === "rem" ? 16 : 1);
}

/** Reports a width that no phone has room for, unless it starts at a breakpoint, such as `sm:w-96`. */
export default defineRule({
  meta: {
    type: "problem",
    docs: { description: `Disallow fixed widths above ${WIDEST}px without a size for phones.` },
  },
  create(context) {
    function check(node: ESTree.Node, text: string) {
      const classes = text.split(/\s+/u);
      const tooWide = classes.find((name) => pixelsOf(name) > WIDEST);
      if (!tooWide) return;
      // A `min-width` wins over `max-width`, so only a plain width can shrink.
      if (!tooWide.startsWith("min-") && classes.some((name) => SHRINKS.test(name))) return;
      context.report({
        node,
        message: `${tooWide} is wider than a phone has room for. Write w-full sm:${tooWide}, or add max-w-full.`,
      });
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
