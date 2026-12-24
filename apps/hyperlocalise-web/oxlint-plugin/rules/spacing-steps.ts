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

/** Steps between the ones in DESIGN.md, and the nearest ones to use. They are for the inside of components/ui. */
const NEAREST = new Map([
  ["0.75u", `"0.5u" or "1u"`],
  ["1.25u", `"1u" or "1.5u"`],
  ["2.5u", `"2u" or "3u"`],
]);
const SPACE_PROP = /^(?:spacing[XY]?|gap|padding(?:X|Y|Top|Bottom|Start|End)?)$/u;

/** The steps an attribute can have, also inside a condition or a value per screen size. */
function steps(node: unknown): ESTree.StringLiteral[] {
  if (Array.isArray(node)) return node.flatMap(steps);
  if (typeof node !== "object" || node === null || !("type" in node)) return [];
  if (node.type === "Literal" && "value" in node) {
    return typeof node.value === "string" && NEAREST.has(node.value)
      ? [node as ESTree.StringLiteral]
      : [];
  }
  return Object.entries(node).flatMap(([key, value]) => (key === "parent" ? [] : steps(value)));
}

export default defineRule({
  meta: {
    type: "problem",
    docs: {
      description: "Disallow spacing between the steps in DESIGN.md.",
    },
  },
  create(context) {
    return {
      JSXAttribute(node) {
        if (node.name.type !== "JSXIdentifier" || !SPACE_PROP.test(node.name.name)) return;
        for (const step of steps(node.value)) {
          context.report({
            node: step,
            message: `"${step.value}" is not a spacing step for features. Use ${NEAREST.get(step.value)}. DESIGN.md says which goes where.`,
          });
        }
      },
    };
  },
});
