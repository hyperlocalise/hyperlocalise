"use client";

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

const MESSAGE =
  'This reads "1 files" when the count is 1, and many languages need more than two forms. Write {count, plural, one {# file} other {# files}} and pass the count as a number.';

// A placeholder that holds an amount, such as {count}, {fileCount, number} or {days}, with up to
// two words between it and a plural noun: "{count} preview rows".
const COUNTED_NOUN =
  /(\S+ )?\{(?:count|\w+Count|countLabel|days|duration|hours|minutes|occurrences|total)(?:, number)?\}\+? ((?:[a-z-]+ ){0,2}?)(?:[a-z]+[^isu\W]s|people)\b/gu;

// Words that start a new phrase, so the noun after them is not what the placeholder counts.
const NEW_PHRASE = /\b(?:across|at|by|for|from|in|into|of|on|or|this|to|with)\b/u;

function lacksPlural(text: string) {
  if (/, plural,/u.test(text)) return false;
  return [...text.matchAll(COUNTED_NOUN)].some(
    // "3 of {total} files" agrees with neither number in a way we can fix here.
    ([, before, words = ""]) => before !== "of " && !NEW_PHRASE.test(words),
  );
}

function staticText(node: ESTree.Node | null | undefined): string | null {
  if (node?.type === "Literal") return typeof node.value === "string" ? node.value : null;
  if (node?.type === "TemplateLiteral" && node.expressions.length === 0) {
    return node.quasis[0]?.value.cooked ?? null;
  }
  return null;
}

export default defineRule({
  meta: {
    type: "problem",
    docs: {
      description: "Require a plural in messages that count something.",
    },
  },
  create(context) {
    function check(node: ESTree.Node | null | undefined) {
      const text = staticText(node);
      if (node && text !== null && lacksPlural(text)) context.report({ node, message: MESSAGE });
    }

    return {
      Property(node) {
        if (node.key.type === "Identifier" && node.key.name === "defaultMessage") check(node.value);
      },
      JSXAttribute(node) {
        if (node.name.type === "JSXIdentifier" && node.name.name === "defaultMessage") {
          check(node.value);
        }
      },
    };
  },
});
