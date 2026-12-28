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

const OTHER_WORDS = /\b(?:could not|couldn’t|(?:was |were )?unable to|failed to)\b/i;

// "Projects failed to load", "The tags couldn't be saved". A comma or colon means the sentence says
// more than what failed, such as "The file was saved, but its edits couldn't be written back".
const NAME_FIRST =
  /^(?!Couldn't\b)[^.,:{]+ couldn't (?:load|start|be (?:loaded|saved|started|opened|deleted|updated|downloaded|uploaded|imported|removed|created|read|found|reached))(?=\.|$)/;

const RETRY = /\bplease (?:retry|try again)\b/i;

const WORDS_MESSAGE =
  'Start a failure with "Couldn\'t" and what was not done: "Couldn\'t save the glossary". Then say why and how to fix it.';
const RETRY_MESSAGE = 'Say "Try again", without "please".';

function messageText(node: ESTree.Node | null | undefined): string | null {
  if (node?.type === "JSXExpressionContainer") return messageText(node.expression);
  if (node?.type === "Literal" && typeof node.value === "string") return node.value;
  if (node?.type === "TemplateLiteral" && node.quasis.length === 1)
    return node.quasis[0]?.value.cooked ?? null;
  return null;
}

export default defineRule({
  meta: {
    type: "suggestion",
    docs: {
      description: 'Write every failure message the same way, starting with "Couldn\'t".',
    },
  },
  create(context) {
    const check = (value: ESTree.Node | null | undefined) => {
      const text = messageText(value);
      if (!value || text === null) return;
      if (OTHER_WORDS.test(text) || NAME_FIRST.test(text))
        context.report({ node: value, message: WORDS_MESSAGE });
      else if (RETRY.test(text)) context.report({ node: value, message: RETRY_MESSAGE });
    };
    return {
      Property(node) {
        if (node.key.type === "Identifier" && node.key.name === "defaultMessage") check(node.value);
      },
      JSXAttribute(node) {
        if (node.name.type === "JSXIdentifier" && node.name.name === "defaultMessage")
          check(node.value);
      },
    };
  },
});
