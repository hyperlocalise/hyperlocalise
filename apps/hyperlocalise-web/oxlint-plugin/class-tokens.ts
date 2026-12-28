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
import type { Context, ESTree, Visitor } from "@oxlint/plugins";

/**
 * Calls `check` with the words of every text that can hold class names. Classes also live outside
 * `className`, in `cva` calls and in objects, so this reads every string of a file.
 */
export function visitClassTokens(
  check: (node: ESTree.Node, tokens: string[], context: Context) => void,
) {
  return (context: Context): Visitor => {
    const visit = (node: ESTree.Node, text: string | null | undefined) => {
      const tokens = text?.split(/\s+/u).filter(Boolean) ?? [];
      if (tokens.length > 0) check(node, tokens, context);
    };
    return {
      Literal(node) {
        if (typeof node.value === "string") visit(node, node.value);
      },
      TemplateElement(node) {
        visit(node, node.value.cooked);
      },
    };
  };
}

/** `hover:bg-muted!` without its variants and its important mark: `bg-muted`. */
export function baseClass(token: string) {
  let depth = 0;
  let start = 0;
  for (let index = 0; index < token.length; index += 1) {
    const character = token[index];
    if (character === "[" || character === "(") depth += 1;
    else if (character === "]" || character === ")") depth -= 1;
    else if (character === ":" && depth === 0) start = index + 1;
  }
  return token.slice(start).replace(/^!|!$/gu, "");
}

/** The variants of a class, such as `dark:hover:` of `dark:hover:bg-muted`. */
export function variantsOf(token: string) {
  const base = baseClass(token);
  return token.replace(/!$/u, "").slice(0, -base.length || undefined);
}
