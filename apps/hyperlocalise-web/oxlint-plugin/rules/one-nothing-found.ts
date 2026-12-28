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

const MESSAGE =
  "Say that filters or a search left nothing with NothingFound from components/ui/nothing-found, so that every list says what was searched and how to clear it.";

const NO_MATCH = /^(No|Nothing)\b.*\bmatch(es)?\b.*\bfilters?\b/;

/** Reports a message of a feature's own that says no row matches the filters. */
export default defineRule({
  meta: {
    type: "suggestion",
    docs: { description: "Require NothingFound for a list that filters or a search leave empty." },
  },
  create(context) {
    return {
      Property(node) {
        if (
          node.key.type === "Identifier" &&
          node.key.name === "defaultMessage" &&
          node.value.type === "Literal" &&
          typeof node.value.value === "string" &&
          NO_MATCH.test(node.value.value)
        ) {
          context.report({ node: node.value, message: MESSAGE });
        }
      },
    };
  },
});
