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
import { describe, expect, it, vi } from "vite-plus/test";

import { savedSyncDraft, type SyncDraft } from "./content-sync";
import { connections, contentSync } from "./content-sync.fixture";
import { syncForm } from "./sync-form";

const savedDraft = savedSyncDraft(contentSync.sync)!;

function formWith(change: Partial<SyncDraft> | null) {
  const onDraftChange = vi.fn<(draft: SyncDraft) => void>();
  const form = syncForm({
    saved: contentSync.sync,
    draft: change && { ...savedDraft, ...change },
    connections: { data: connections, isLoaded: true, isPrevious: false, isError: false },
    content: { items: [], isLoading: false, isError: false },
    canManage: true,
    onDraftChange,
  });
  return { form, onDraftChange };
}

describe("syncForm", () => {
  it("has nothing changed without a draft, or with one that is back to what is saved", () => {
    expect(formWith(null).form.changed.size).toBe(0);
    expect(formWith({ branch: ` ${savedDraft.branch} ` }).form.changed.size).toBe(0);
  });

  it("names each option that differs", () => {
    const { form } = formWith({ branch: "main", providerFolder: "i18n" });
    expect([...form.changed]).toEqual(["branch", "providerFolder"]);
    expect(form.isDirty).toBe(true);
  });

  it("counts a commit message as changed only when its text differs", () => {
    expect([...formWith({ commitMessage: "WEB-12 Texts" }).form.changed]).toEqual([
      "commitMessage",
    ]);
    expect(formWith({ commitMessage: "  " }).form.isDirty).toBe(false);
  });

  it("counts another service as one change, not one for each option that comes with it", () => {
    const other = savedDraft.provider === "github" ? "gitlab" : "github";
    const { form, onDraftChange } = formWith(null);
    form.chooseProvider(other);
    expect([...formWith(onDraftChange.mock.calls[0]![0]).form.changed]).toEqual(["provider"]);
  });
});
