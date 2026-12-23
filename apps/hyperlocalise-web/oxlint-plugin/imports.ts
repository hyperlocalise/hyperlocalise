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

import type { ESTree, Visitor } from "@oxlint/plugins";

/** The imported file's path from `root` without its extension, or the name of a package. */
function importedPath(source: string, filename: string, root: string) {
  if (source.startsWith("@/")) return `src/${source.slice(2)}`;
  if (!source.startsWith(".")) return source;
  return relative(root, resolve(dirname(filename), source))
    .split(sep)
    .join("/");
}

/** Calls `check` for every way `filename` can import something. */
export function importVisitor(
  filename: string,
  root: string,
  check: (imported: string, node: ESTree.Node) => void,
): Visitor {
  function visit(source: ESTree.Node | null) {
    if (source?.type !== "Literal" || typeof source.value !== "string") return;
    check(importedPath(source.value, filename, root), source);
  }

  return {
    ImportDeclaration: (node) => visit(node.source),
    ExportNamedDeclaration: (node) => visit(node.source),
    ExportAllDeclaration: (node) => visit(node.source),
    ImportExpression: (node) => visit(node.source),
    TSImportType: (node) => visit(node.source),
  };
}
