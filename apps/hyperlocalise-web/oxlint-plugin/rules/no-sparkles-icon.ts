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

const SPARKLE_NAME = /sparkle/iu;
// Icon-map keys such as `<Icon name="sparkle" />` reach the icon as a plain string.
const SPARKLE_ICON_KEY = /^sparkles?$/u;
const ICON_SOURCES = new Set(["@phosphor-icons/react", "lucide-react"]);

const MESSAGE =
  "We mark AI with our unicorn, not a sparkle. Use UnicornIcon from @/components/unicorn-icon/unicorn-icon, or an icon for the action itself (TranslateIcon for translation).";

export default defineRule({
  meta: {
    type: "problem",
    docs: {
      description: "Disallow sparkle icons. AI features use the unicorn.",
    },
  },
  create(context) {
    return {
      ImportDeclaration(node) {
        const source = node.source.value;
        if (!ICON_SOURCES.has(source) && !source.startsWith("@phosphor-icons/react/")) return;
        for (const specifier of node.specifiers) {
          if (specifier.type !== "ImportSpecifier") continue;
          const imported =
            specifier.imported.type === "Identifier"
              ? specifier.imported.name
              : specifier.imported.value;
          if (SPARKLE_NAME.test(imported)) context.report({ node: specifier, message: MESSAGE });
        }
      },
      Literal(node) {
        if (typeof node.value !== "string" || !SPARKLE_ICON_KEY.test(node.value)) return;
        if (node.parent.type === "ImportDeclaration") return;
        context.report({ node, message: MESSAGE });
      },
    };
  },
});
