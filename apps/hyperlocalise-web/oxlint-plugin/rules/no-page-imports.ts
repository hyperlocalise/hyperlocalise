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
import { dirname, relative, resolve, sep } from "node:path";

import { defineRule, type ESTree } from "@oxlint/plugins";

const SOURCE = "src/";
const PAGES = "src/app/";

/** The imported file's path from `root` without its extension, or null for a package. */
function importedPath(source: string, filename: string, root: string) {
  if (source.startsWith("@/")) return `src/${source.slice(2)}`;
  if (!source.startsWith(".")) return null;
  return relative(root, resolve(dirname(filename), source))
    .split(sep)
    .join("/");
}

export default defineRule({
  meta: {
    type: "problem",
    docs: {
      description: "Disallow new imports from src/app in the code that pages share.",
    },
    schema: [
      {
        type: "object",
        properties: {
          // What each older file may keep importing from src/app, by its path from `root`.
          allowed: {
            type: "object",
            additionalProperties: { type: "array", items: { type: "string" } },
          },
          root: { type: "string" },
        },
        additionalProperties: false,
      },
    ],
    defaultOptions: [{}],
  },
  create(context) {
    const options = context.options[0] as
      | { allowed?: Record<string, string[]>; root?: string }
      | undefined;
    const root = options?.root ?? context.cwd;
    const path = relative(root, context.filename).split(sep).join("/");
    if (!path.startsWith(SOURCE) || path.startsWith(PAGES)) return {};

    const allowed = new Set(options?.allowed?.[path]);
    const unused = new Set(allowed);

    function check(source: ESTree.Node | null) {
      if (source?.type !== "Literal" || typeof source.value !== "string") return;
      const imported = importedPath(source.value, context.filename, root);
      if (!imported?.startsWith(PAGES)) return;
      unused.delete(imported);
      if (allowed.has(imported)) return;
      context.report({
        node: source,
        message:
          "Shared code can't import from src/app. Move what both need to src/components, src/hooks or src/lib, and import it from there.",
      });
    }

    return {
      ImportDeclaration: (node) => check(node.source),
      ExportNamedDeclaration: (node) => check(node.source),
      ExportAllDeclaration: (node) => check(node.source),
      ImportExpression: (node) => check(node.source),
      TSImportType: (node) => check(node.source),
      "Program:exit"() {
        for (const imported of unused) {
          context.report({
            loc: { line: 1, column: 0 },
            message: `This file no longer imports ${imported}. Remove it from oxlint-plugin/page-imports.json.`,
          });
        }
      },
    };
  },
});
