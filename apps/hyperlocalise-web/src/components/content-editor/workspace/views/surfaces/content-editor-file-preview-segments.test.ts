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

import {
  previewSegmentCandidates,
  SavedTranslationsTracker,
} from "./content-editor-file-preview-segments";

describe("SavedTranslationsTracker", () => {
  it("does not count rows loading, and counts each save once", () => {
    const tracker = new SavedTranslationsTracker();
    expect(tracker.update([{ id: "a", sourceText: "Hello" }])).toBe(0);
    // The translation arrives from the server: not a save.
    expect(
      tracker.update([{ id: "a", sourceText: "Hello", saved: { text: "", status: "pending" } }]),
    ).toBe(0);

    const saved = [{ id: "a", sourceText: "Hello", saved: { text: "Bonjour", status: "draft" } }];
    expect(tracker.update(saved)).toBe(1);
    // Rendering again with the same rows keeps the revision.
    expect(tracker.update(saved)).toBe(1);

    expect(
      tracker.update([
        { id: "a", sourceText: "Hello", saved: { text: "Bonjour", status: "approved" } },
      ]),
    ).toBe(2);
  });

  it("does not count the text the preview saved, but counts the next one from elsewhere", () => {
    const tracker = new SavedTranslationsTracker();
    const row = (text: string, status: string) => [
      { id: "a", sourceText: "Hello", saved: { text, status } },
    ];
    tracker.update(row("", "pending"));

    tracker.savedFromPreview("a", "Bonjour");
    expect(tracker.update(row("Bonjour", "needs_review"))).toBe(0);
    expect(tracker.update(row("Salut", "needs_review"))).toBe(1);
  });
});

describe("previewSegmentCandidates", () => {
  it("offers the saved translation first, then the source", () => {
    expect(
      previewSegmentCandidates([
        { id: "a", sourceText: "Hello", saved: { text: "Bonjour", status: "draft" } },
        { id: "b", sourceText: "Bye", saved: { text: "", status: "pending" } },
        { id: "c", sourceText: "Later" },
      ]),
    ).toEqual([
      { id: "a", texts: ["Bonjour", "Hello"] },
      { id: "b", texts: ["Bye"] },
      { id: "c", texts: ["Later"] },
    ]);
  });
});
