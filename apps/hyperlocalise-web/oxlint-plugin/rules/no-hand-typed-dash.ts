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

const COMPONENT = "@/components/ui/no-value";

/** A dash with nothing else, as in `value ?? "—"`. */
const LONE_DASH = /^\s*[—–]\s*$/;

const message = `A dash typed by hand looks different on every screen, and screen readers skip it. Use NoValue from ${COMPONENT}, a Skeleton while the value loads, or ValueLoadError when it did not load.`;

export default defineRule({
  meta: {
    type: "problem",
    docs: {
      description: "Where there is no value, the sign is NoValue, not a dash typed by hand.",
    },
  },
  create(context) {
    return {
      Literal(node) {
        if (typeof node.value !== "string" || !LONE_DASH.test(node.value)) return;
        // Code that looks for a dash, or puts one between two texts.
        const { type } = node.parent;
        if (type === "CallExpression" || type === "BinaryExpression" || type === "ArrayExpression")
          return;
        context.report({ node, message });
      },
      JSXText(node) {
        if (!LONE_DASH.test(node.value)) return;
        // Between two values, as in "Jan – Mar", it is a range.
        const { parent } = node;
        const children =
          "children" in parent && Array.isArray(parent.children) ? parent.children : [];
        const isAlone = children.every(
          (child) => child === node || (child.type === "JSXText" && child.value.trim() === ""),
        );
        if (isAlone) context.report({ node, message });
      },
    };
  },
});
