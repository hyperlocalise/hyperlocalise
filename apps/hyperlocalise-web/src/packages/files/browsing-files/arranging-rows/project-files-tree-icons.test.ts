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
import { createFileTreeIconResolver } from "@pierre/trees";
import { describe, expect, it } from "vite-plus/test";

import { projectFilesTreeIcons } from "./project-files-tree-icons";

describe("projectFilesTreeIcons", () => {
  it("gives each row the tile of its kind, which the sprite holds", () => {
    const icons = projectFilesTreeIcons([
      ["Recipe.docx", "document"],
      ["web/page.json", "text"],
    ]);
    const { resolveIcon } = createFileTreeIconResolver(icons);

    for (const [path, kind] of [
      ["Recipe.docx", "document"],
      ["web/page.json", "text"],
    ] as const) {
      const { name } = resolveIcon("file-tree-icon-file", path);
      expect(name).toBe(`project-files-kind-${kind}`);
      expect(icons.spriteSheet).toContain(`id="${name}"`);
    }
  });
});
