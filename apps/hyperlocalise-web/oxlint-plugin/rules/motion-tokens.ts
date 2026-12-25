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

import { baseClass, visitClassTokens } from "../class-tokens.ts";

const MESSAGES: [RegExp, string][] = [
  [/^ease-in(?:-out)?$/u, "starts slowly, just when people are watching. Use ease-out-quint."],
  [
    /^transition-all$/u,
    "also animates what nobody meant to move. Name what changes, such as transition-colors.",
  ],
  // 75ms is for things that follow the pointer.
  [
    /^duration-(?!75$)(?:\d+|\[.+\])$/u,
    "is a duration of its own. Use duration-enter, -exit, -feedback, -move or -progress.",
  ],
  [/^animate-(?:spin|ping|bounce)$/u, "is a loader of its own. Use Spinner or OperationProgress."],
  [/^animate-pulse$/u, "is a loading placeholder of its own. Use Skeleton."],
];

export default defineRule({
  meta: {
    type: "problem",
    docs: { description: "Take the timing of motion from the tokens in DESIGN-TOKENS.md." },
  },
  create(context) {
    return {
      ...visitClassTokens((node, tokens) => {
        for (const token of tokens) {
          const message = MESSAGES.find(([pattern]) => pattern.test(baseClass(token)))?.[1];
          if (message) context.report({ node, message: `"${token}" ${message}` });
        }
      })(context),
      Property(node) {
        if (
          node.key.type === "Identifier" &&
          node.key.name === "behavior" &&
          node.value.type === "Literal" &&
          node.value.value === "smooth"
        )
          context.report({
            node,
            message:
              "Some people ask for less motion. Use preferredScrollBehavior() from @/lib/primitives/scroll-behavior.",
          });
      },
    };
  },
});
