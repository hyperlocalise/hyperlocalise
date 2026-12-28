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
  'Text with dir="auto" can be in another language than the page. Say which with `lang`: contentLang(locale) from @/lib/i18n/content-language for a source or translation, and "" for text people wrote in any language. The font size, line breaks and screen reader voice follow it.';

export default defineRule({
  meta: {
    type: "problem",
    docs: { description: 'Text with dir="auto" says its language.' },
  },
  create(context) {
    return {
      JSXOpeningElement(node) {
        let hasAutoDirection = false;
        for (const attribute of node.attributes) {
          // Spread props may carry the language.
          if (attribute.type === "JSXSpreadAttribute") continue;
          if (attribute.name.type !== "JSXIdentifier") continue;
          if (attribute.name.name === "lang") return;
          if (attribute.name.name === "dir" && attribute.value) {
            hasAutoDirection = /"auto"|'auto'/u.test(context.sourceCode.getText(attribute.value));
          }
        }
        if (hasAutoDirection) context.report({ node, message: MESSAGE });
      },
    };
  },
});
