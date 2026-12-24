// @vitest-environment happy-dom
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
import { act, cleanup, fireEvent, screen } from "@testing-library/react";
import { toast } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { ContentEditorEditsStore } from "../project-file/live-sync/content-editor-edits-store";
import {
  ContentEditorRefusedSaves,
  ContentEditorRefusedSavesContext,
} from "../project-file/content-editor-refused-saves";
import type { ContentEditorCellNotice } from "../project-file/live-sync/content-editor-conflicts-store";
import type { ContentEditorLiveSync } from "../project-file/live-sync/content-editor-live-sync";
import { ContentEditorLiveSyncContext } from "../project-file/live-sync/content-editor-live-sync-context";
import { renderWithContentEditorProviders } from "../shared/content-editor-test-utils";
import { ContentEditorConflictNotice } from "./content-editor-conflict-notice";

const cell = { sourcePath: "en.json", targetLocale: "fr", segmentId: "a" };
const keepMine = vi.fn(() => Promise.resolve(true));
const takeTheirs = vi.fn();
const writeText = vi.fn((_text: string) => Promise.resolve());
let edits: ContentEditorEditsStore;
let mine: string | undefined;

function show(notice: ContentEditorCellNotice) {
  renderWithContentEditorProviders(
    <ContentEditorLiveSyncContext.Provider
      value={{ edits, keepMine, takeTheirs } as unknown as ContentEditorLiveSync}
    >
      <ContentEditorConflictNotice segmentIds={["a"]} targetLocale="fr" />
    </ContentEditorLiveSyncContext.Provider>,
  );
  act(() => edits.conflicts.show(notice));
}
const press = (name: string) =>
  act(async () => {
    fireEvent.click(screen.getByRole("button", { name }));
  });

describe("ContentEditorConflictNotice", () => {
  beforeEach(() => {
    mine = "Salut";
    vi.spyOn(navigator.clipboard, "writeText").mockImplementation(writeText);
    edits = new ContentEditorEditsStore(() => Promise.resolve());
    edits.conflicts.setDrafts({
      isDirty: () => true,
      subscribe: () => () => {},
      unsavedText: () => mine,
    });
  });
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("shows the other text and who wrote it when a save is refused", async () => {
    const notice = {
      ...cell,
      kind: "conflict",
      theirs: "Coucou",
      changedBy: "Grace Hopper",
      approve: false,
    } as const;
    show(notice);
    expect(screen.getByRole("alert").textContent).toContain("Grace Hopper changed");
    expect(screen.getByText("Coucou")).toBeTruthy();
    await press("Keep mine");
    expect(keepMine).toHaveBeenCalledExactlyOnceWith(notice);
    await press("Take theirs");
    expect(takeTheirs).toHaveBeenCalledExactlyOnceWith(notice);
  });

  it("says why the checks stop the text, and lets the person try again", async () => {
    const toastError = vi.spyOn(toast, "error");
    keepMine.mockRejectedValueOnce(new Error("Fix the glossary term first"));
    show({ ...cell, kind: "conflict", theirs: "Coucou", changedBy: "", approve: false });
    await press("Keep mine");
    expect(toastError).toHaveBeenCalledExactlyOnceWith("Fix the glossary term first");
    expect(screen.getByRole("button", { name: "Keep mine" })).toHaveProperty("disabled", false);
  });

  it("shows the newer text without live sync, until the row is saved or the text is taken", async () => {
    const refusedSaves = new ContentEditorRefusedSaves();
    const discard = vi.fn();
    let isDirty = true;
    let settle = () => {};
    refusedSaves.attachDrafts({
      isDirty: () => isDirty,
      subscribe: (listener) => {
        settle = listener;
        return () => {};
      },
      discard,
    });
    renderWithContentEditorProviders(
      <ContentEditorRefusedSavesContext.Provider value={refusedSaves}>
        <ContentEditorConflictNotice segmentIds={["a"]} targetLocale="fr" />
      </ContentEditorRefusedSavesContext.Provider>,
    );

    act(() => refusedSaves.show(cell, "Coucou", false));
    expect(screen.getByRole("alert").textContent).toContain("Save again to replace");
    expect(screen.getByText("Coucou")).toBeTruthy();
    // The editor's own save does this, with its checks.
    expect(screen.queryByRole("button", { name: "Keep mine" })).toBeNull();
    act(() => settle());
    expect(screen.queryByRole("alert")).toBeTruthy();
    isDirty = false;
    act(() => settle());
    expect(screen.queryByRole("alert")).toBeNull();

    // A row with no unsaved text shows the newer text itself.
    act(() => refusedSaves.show(cell, "Coucou", false));
    expect(screen.queryByRole("alert")).toBeNull();

    isDirty = true;
    act(() => refusedSaves.show(cell, "Coucou", false));
    await press("Take theirs");
    expect(discard).toHaveBeenCalledExactlyOnceWith({ ...cell, savedText: "Coucou" });
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("keeps the new text out of the way until it is asked for", async () => {
    show({ ...cell, kind: "changed", theirs: "Coucou" });
    expect(screen.getByRole("status").textContent).toContain("Your unsaved text is still here");
    expect(screen.queryByText("Coucou")).toBeNull();
    expect(screen.queryByRole("button", { name: "Take theirs" })).toBeNull();
    await press("View the new text");
    expect(screen.getByText("Coucou")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Take theirs" })).toBeTruthy();
  });

  it("lets the text of a deleted string be copied", async () => {
    show({ ...cell, kind: "deleted" });
    expect(screen.getByRole("alert").textContent).toContain("your text can't be saved");
    await press("Copy my text");
    expect(writeText).toHaveBeenCalledExactlyOnceWith("Salut");
  });

  it("only says so when a deleted string had no unsaved text", () => {
    mine = undefined;
    show({ ...cell, kind: "deleted" });
    expect(screen.getByRole("alert").textContent).toContain("This string was deleted");
    expect(screen.queryByRole("button")).toBeNull();
  });
});
