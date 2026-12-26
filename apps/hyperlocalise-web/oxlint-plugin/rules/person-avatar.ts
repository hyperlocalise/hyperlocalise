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
  "A person looks the same everywhere: their picture, or their initials in their own color. Use PersonAvatar from @/components/ui/person-avatar, and AgentAvatar for the agent.";

type Node = { type: string; [key: string]: unknown };

/** An icon, such as the agent's unicorn, is not a person's initials. */
function isIcon(node: Node): boolean {
  if (node.type === "JSXText") return (node.value as string).trim() === "";
  return node.type === "JSXElement";
}

export default defineRule({
  meta: {
    type: "problem",
    docs: { description: "People's initials come from PersonAvatar, not from an AvatarFallback." },
  },
  create(context) {
    /** What this file calls `AvatarFallback` from components/ui. Emails have an avatar of their own. */
    let fallback: string | null = null;
    return {
      ImportDeclaration(node) {
        if (!/(?:^|\/)ui\/avatar$/.test(node.source.value)) return;
        for (const specifier of node.specifiers) {
          if (
            specifier.type === "ImportSpecifier" &&
            specifier.imported.type === "Identifier" &&
            specifier.imported.name === "AvatarFallback"
          ) {
            fallback = specifier.local.name;
          }
        }
      },
      JSXElement(node) {
        const { name } = node.openingElement;
        if (!fallback || name.type !== "JSXIdentifier" || name.name !== fallback) return;
        if ((node.children as unknown as Node[]).every(isIcon)) return;
        context.report({ node, message: MESSAGE });
      },
    };
  },
});
