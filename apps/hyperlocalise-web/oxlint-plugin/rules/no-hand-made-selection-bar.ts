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

const SELECTED_COUNT = /^\{count(?:, number)?\} (?:\w+ )?selected$|\{# (?:\w+ )?selected\}\s*\}$/;

const MESSAGE =
  "Selected rows have one bar in every list. Use SelectionBar from components/ui, which shows how many are selected.";

// Every bar for selected rows starts with a count, so its text is where a hand-made one shows.
export default defineRule({
  meta: {
    type: "suggestion",
    docs: {
      description: "Disallow count texts such as `{count} selected` outside SelectionBar.",
    },
  },
  create(context) {
    return {
      Property(node) {
        if (node.key.type !== "Identifier" || node.key.name !== "defaultMessage") return;
        const { value } = node;
        if (value.type !== "Literal" || typeof value.value !== "string") return;
        if (SELECTED_COUNT.test(value.value.trim()))
          context.report({ node: value, message: MESSAGE });
      },
    };
  },
});
