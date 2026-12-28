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

const COLORED =
  "(?:bg|text|border(?:-[xytrblse])?|divide|ring|outline|fill|stroke|from|via|to|decoration|caret|shadow)";
const PALETTE =
  "(?:gray|slate|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)";

const PALETTE_STEP = new RegExp(`^${COLORED}-${PALETTE}-\\d+(?:/\\d+)?$`, "u");
const TYPED_COLOR = new RegExp(`^${COLORED}-\\[(?:#|rgba?\\(|hsla?\\(|oklch\\()`, "u");
const DARK_COLOR = new RegExp(
  `^${COLORED}-(?:\\[(?!var\\()|${PALETTE}-|background|foreground|card|muted|accent|primary|secondary|info|success|warning|destructive|neutral|border|input)`,
  "u",
);
const FAINT_FILL = /^bg-(?:muted|accent|secondary)\/\d+$/u;
const FAINT_LINE = /^(?:border(?:-[xytrblse])?|divide)-border\/\d+$/u;
const TINT = /^bg-(primary|info|success|warning|destructive|neutral)(?:-solid)?\/\d+$/u;
const FAINT_TEXT = /^text-[a-z-]+\/\d+$/u;
// A size and a line height, such as `text-sm/6`.
const TEXT_SIZE = /^text-(?:\d?xs|sm|base|lg|\d?xl)\//u;

function problem(token: string): string | null {
  const name = baseClass(token);
  if (PALETTE_STEP.test(name) || TYPED_COLOR.test(name))
    return `"${token}" is a color without a meaning. Use a token from DESIGN-TOKENS.md, such as text-muted-foreground or bg-success-muted.`;
  if (/(?:^|:)dark:/u.test(variantsOf(token)) && DARK_COLOR.test(name))
    return `Tokens switch between light and dark by themselves. Remove "${token}", or fix the token.`;
  if (FAINT_FILL.test(name))
    return `"${token}" is one more shade of grey. Use bg-muted-faint for a quiet surface and bg-accent-muted for hover.`;
  if (FAINT_LINE.test(name)) return `Write a faint line as border-border-faint, not "${token}".`;
  const intent = TINT.exec(name)?.[1];
  if (intent)
    return `A tint with opacity changes with what is under it. Use bg-${intent}-muted, not "${token}".`;
  if (FAINT_TEXT.test(name) && !TEXT_SIZE.test(name))
    return `Text has three shades: text-foreground, text-muted-foreground and text-subtle-foreground. Use one, not "${token}".`;
  return null;
}

export default defineRule({
  meta: {
    type: "problem",
    docs: { description: "Take colors from the tokens in DESIGN-TOKENS.md." },
  },
  create: visitClassTokens((node, tokens, context) => {
    for (const token of tokens) {
      const message = problem(token);
      if (message) context.report({ node, message });
    }
  }),
});
