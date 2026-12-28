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

import { baseClass, variantsOf, visitClassTokens } from "../class-tokens.ts";

/** What follows a side in a class name: a number, a value in brackets, or a named size. */
const VALUE = String.raw`(?:-(?:\d[\w./]*|\[.+\]|\(.+\)|px|full|auto|none|xs|sm|md|lg|xl|[2-4]xl))`;
const LEFT_OR_RIGHT: [RegExp, Record<string, string>][] = [
  [new RegExp(`^(-?scroll-m|-?m|scroll-p|p)([lr])(${VALUE})$`, "u"), { l: "s", r: "e" }],
  [new RegExp(`^(-?)(left|right)(${VALUE})$`, "u"), { left: "start", right: "end" }],
  [
    new RegExp(`^(rounded-)(l|r|tl|tr|bl|br)(${VALUE}?)$`, "u"),
    { l: "s", r: "e", tl: "ss", tr: "se", bl: "es", br: "ee" },
  ],
  [/^(border-)([lr])((?:-.+)?)$/u, { l: "s", r: "e" }],
  [/^(text-|float-|clear-)(left|right)()$/u, { left: "start", right: "end" }],
];

/** The class for the start or end of the line, or null for a class without a left or right. */
function startEndClass(name: string) {
  // The middle is the middle in both directions.
  if (/^(?:left|right)-1\/2$/u.test(name)) return null;
  for (const [pattern, sides] of LEFT_OR_RIGHT) {
    const [, before, side, after] = pattern.exec(name) ?? [];
    if (side) return `${before}${sides[side]}${after}`;
  }
  return null;
}

/** A class for one direction, or for a popup that knows on which side it opened. */
const KNOWS_ITS_SIDE = /(?:^|:)(?:rtl|ltr|data-\[side=(?:left|right)\]):/u;

export default defineRule({
  meta: {
    type: "problem",
    docs: { description: "Use start/end classes, which also work in right-to-left languages." },
  },
  create: visitClassTokens((node, tokens, context) => {
    for (const token of tokens) {
      const name = baseClass(token);
      const better = startEndClass(name);
      if (!better || KNOWS_ITS_SIDE.test(variantsOf(token))) continue;
      context.report({
        node,
        message: `${name} stays on one side in right-to-left languages. Use ${better}. For a place on a picture, a timeline or a canvas, disable this rule and say why.`,
      });
    }
  }),
});
