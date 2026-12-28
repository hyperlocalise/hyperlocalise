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
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { ContentEditorConflictsStore } from "./conflicts-store";
import { ContentEditorRefusedSaves, ContentEditorRefusedSavesContext } from "./refused-saves";
import type { ContentEditorCellNotice } from "./conflicts-store";
import type { ContentEditorLiveEditing } from "./live-editing";
import { ContentEditorLiveEditingContext } from "./live-editing";
import { renderWithIntl } from "@/packages/render-with-intl";
import {
  ContentEditorFailures,
  ContentEditorFailuresContext,
} from "@/packages/content-editor/showing-failures/failures";
import {
  ContentEditorChangedSource,
  ContentEditorConflictMark,
  ContentEditorConflictNotice,
} from "./conflict-notice";

const cell = { sourcePath: "en.json", targetLocale: "fr", segmentId: "a" };
const keepMine = vi.fn(() => Promise.resolve(true));
const takeTheirs = vi.fn();
const keepOverSource = vi.fn(() => Promise.resolve(true));
const restore = vi.fn(() => true);
const writeText = vi.fn((_text: string) => Promise.resolve());
let edits: { conflicts: ContentEditorConflictsStore };
let failures: ContentEditorFailures;
let mine: string | undefined;
let sourceText: string;

function show(notice: ContentEditorCellNotice) {
  renderWithIntl(
    <ContentEditorLiveEditingContext.Provider
      value={{ edits, keepMine, takeTheirs } as unknown as ContentEditorLiveEditing}
    >
      <ContentEditorFailuresContext.Provider value={failures}>
        <ContentEditorConflictNotice segmentIds={["a"]} targetLocale="fr" />
      </ContentEditorFailuresContext.Provider>
    </ContentEditorLiveEditingContext.Provider>,
  );
  act(() => edits.conflicts.show(notice));
}
const noteText = () => screen.queryByTestId("content-editor-conflict-notice")?.textContent;
const press = (name: string) =>
  act(async () => {
    fireEvent.click(screen.getByRole("button", { name }));
  });

describe("ContentEditorConflictNotice", () => {
  beforeEach(() => {
    mine = "Salut";
    failures = new ContentEditorFailures();
    failures.results.addPlace("a");
    sourceText = "Hello friend";
    vi.spyOn(navigator.clipboard, "writeText").mockImplementation(writeText);
    edits = { conflicts: new ContentEditorConflictsStore() };
    edits.conflicts.setDrafts({
      isDirty: () => true,
      subscribe: () => () => {},
      unsavedText: () => mine,
      sourceText: () => sourceText,
      restore,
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
    expect(screen.getByRole("alert").textContent).toContain("Grace Hopper saved this string first");
    expect(screen.getByText("Coucou")).toBeTruthy();
    await press("Keep mine");
    expect(keepMine).toHaveBeenCalledExactlyOnceWith(notice);
    await press("Take theirs");
    expect(takeTheirs).toHaveBeenCalledExactlyOnceWith(notice);
  });

  it("says why the checks stop the text, and lets the person try again", async () => {
    keepMine.mockRejectedValueOnce(new Error("Fix the glossary term first"));
    show({ ...cell, kind: "conflict", theirs: "Coucou", changedBy: "", approve: false });
    await press("Keep mine");
    expect(screen.getByText("Fix the glossary term first")).toBeTruthy();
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
    renderWithIntl(
      <ContentEditorRefusedSavesContext.Provider value={refusedSaves}>
        <ContentEditorConflictNotice segmentIds={["a"]} targetLocale="fr" />
      </ContentEditorRefusedSavesContext.Provider>,
    );

    act(() => refusedSaves.show(cell, { theirs: "Coucou", changedBy: "", approve: false }));
    expect(screen.getByRole("alert").textContent).toContain("Someone else saved this string first");
    expect(screen.getByText("Coucou")).toBeTruthy();
    act(() => settle());
    expect(screen.queryByRole("alert")).toBeTruthy();
    isDirty = false;
    act(() => settle());
    expect(screen.queryByRole("alert")).toBeNull();

    // A row with no unsaved text shows the newer text itself.
    act(() => refusedSaves.show(cell, { theirs: "Coucou", changedBy: "", approve: false }));
    expect(screen.queryByRole("alert")).toBeNull();

    isDirty = true;
    act(() => refusedSaves.show(cell, { theirs: "Coucou", changedBy: "", approve: false }));
    await press("Take theirs");
    expect(discard).toHaveBeenCalledExactlyOnceWith({ ...cell, savedText: "Coucou" });
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("shows both texts when someone else saves while the person types", () => {
    show({ ...cell, kind: "changed", theirs: "Coucou" });
    expect(noteText()).toContain("Nothing is lost");
    expect(screen.getByText("Coucou")).toBeTruthy();
    expect(screen.getByText("Salut")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Keep mine" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Take theirs" })).toBeTruthy();
  });

  it("puts the person's text back after they took the other one", async () => {
    show({ ...cell, kind: "changed", theirs: "Coucou" });
    await press("Take theirs");
    const result = failures.results.onString("a");
    expect(result?.action?.label).toBe("Undo");
    act(() => result?.action?.onClick());
    expect(restore).toHaveBeenCalledExactlyOnceWith({
      ...cell,
      text: "Salut",
      savedText: "Coucou",
    });
  });

  it("says how many identical strings changed, and keeps the person's text for all of them", async () => {
    show({
      ...cell,
      kind: "conflict",
      theirs: "Coucou",
      changedBy: "Grace Hopper",
      approve: false,
      copies: { changed: 2, total: 3 },
      seenTexts: ["Bonjour", "Coucou"],
    });
    expect(screen.getByRole("alert").textContent).toContain(
      "Grace Hopper changed 2 of these 3 identical strings first",
    );
    expect(screen.getByRole("button", { name: "Keep mine for all 3" })).toBeTruthy();
  });

  it("asks whether the text still fits when the source changes under it", async () => {
    const source = () => {
      renderWithIntl(
        <ContentEditorLiveEditingContext.Provider
          value={{ edits, keepOverSource } as unknown as ContentEditorLiveEditing}
        >
          <ContentEditorChangedSource segmentId="a" sourceLocale="en" targetLocale="fr">
            {sourceText}
          </ContentEditorChangedSource>
          <ContentEditorConflictMark segmentIds={["a"]} targetLocale="fr" />
          <ContentEditorConflictNotice segmentIds={["a"]} targetLocale="fr" />
        </ContentEditorLiveEditingContext.Provider>,
      );
    };
    edits.conflicts.typedOver.follow([cell]);
    source();
    expect(noteText()).toBeUndefined();
    cleanup();

    sourceText = "Hello there friend";
    source();
    expect(noteText()).toContain("The source changed");
    expect(screen.getByText("Source changed")).toBeTruthy();
    expect(document.querySelector("ins")?.textContent).toContain("there");
    await press("My text still fits");
    expect(keepOverSource).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ before: "Hello friend", after: "Hello there friend" }),
    );
  });

  it("saves again without live sync, and leaves a newer refusal to its own note", async () => {
    const refusedSaves = new ContentEditorRefusedSaves();
    const discard = vi.fn();
    refusedSaves.attachDrafts({
      isDirty: () => true,
      subscribe: () => () => {},
      unsavedText: () => mine,
      sourceText: () => sourceText,
      discard,
    });
    const saveAgain = vi.fn(() => Promise.resolve(true));
    refusedSaves.attachSave(saveAgain);
    const { conflicts } = refusedSaves;

    refusedSaves.show(cell, { theirs: "Coucou", changedBy: "", approve: true });
    saveAgain.mockResolvedValueOnce(false);
    await expect(refusedSaves.keepMine(conflicts.noticeOn(["a"], "fr")!)).resolves.toBe(true);
    expect(conflicts.noticeOn(["a"], "fr")).toBeTruthy();
    expect(discard).not.toHaveBeenCalled();

    await refusedSaves.keepMine(conflicts.noticeOn(["a"], "fr")!);
    expect(saveAgain).toHaveBeenLastCalledWith(
      cell,
      expect.objectContaining({ text: "Salut", approve: true }),
    );
    expect(discard).toHaveBeenCalledExactlyOnceWith({ ...cell, savedText: "Salut" });
    expect(conflicts.noticeOn(["a"], "fr")).toBeUndefined();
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
