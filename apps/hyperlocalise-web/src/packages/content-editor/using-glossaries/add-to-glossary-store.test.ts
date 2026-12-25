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
import { describe, expect, it } from "vite-plus/test";

import { ContentEditorAddToGlossaryStore } from "./add-to-glossary-store";

describe("ContentEditorAddToGlossaryStore", () => {
  it("starts over and remembers created glossaries", () => {
    const store = new ContentEditorAddToGlossaryStore();

    store.setDefinition("kept until remount");
    store.prime({
      sourceTerm: "Dashboard",
      targetTerm: "Bảng điều khiển",
      selectedGlossaryId: "glossary-1",
      defaultGlossaryName: "Shared with Product.",
    });
    store.prime({
      sourceTerm: "Later",
      targetTerm: "Sau",
      selectedGlossaryId: "glossary-2",
      defaultGlossaryName: "Shared with Design.",
    });

    expect(store.primaryTerm).toBe("Later");
    expect(store.targetDraft).toBe("Sau");
    expect(store.selectedId).toBe("glossary-2");
    expect(store.newName).toBe("Shared with Design.");
    expect(store.definition).toBe("");

    store.setCreateDialogOpen(true, "Shared with Product.");
    store.rememberCreated({
      id: "glossary-created",
      name: "Product team terms",
      teamId: "team-product",
    });

    expect(store.created).toEqual([
      { id: "glossary-created", name: "Product team terms", teamId: "team-product" },
    ]);
    expect(store.selectedId).toBe("glossary-created");
    expect(store.createDialogOpen).toBe(false);
  });
});
