/*
 * Copyright (c) 2026 Hyperlocalise Pty Ltd
 *
 * Use of this software is governed by the Business Source License 1.1
 * included in this application's LICENSE file.
 *
 * Change Date: Four years after publication of the applicable version.
 *
 * On the Change Date, in accordance with the Business Source License 1.1,
 * use of this software will be governed by the GNU General Public License
 * Version 2.0 or later.
 */
import { describe, expect, it } from "vite-plus/test";

import { diffWords } from "./diff-words";

describe("diffWords", () => {
  it("marks the words that changed between two versions", () => {
    expect(diffWords("Bonjour le monde", "Bonjour tout le monde")).toEqual([
      { kind: "same", text: "Bonjour " },
      { kind: "added", text: "tout " },
      { kind: "same", text: "le monde" },
    ]);
  });

  it("shows a replaced word as a removal then an addition", () => {
    expect(diffWords("Salut", "Bonjour")).toEqual([
      { kind: "removed", text: "Salut" },
      { kind: "added", text: "Bonjour" },
    ]);
  });

  it("never cuts a placeholder or a tag in two", () => {
    expect(diffWords("Hi {user}, <b>go</b>", "Hi {name}, <i>go</i>", "en")).toEqual([
      { kind: "same", text: "Hi " },
      { kind: "removed", text: "{user}" },
      { kind: "added", text: "{name}" },
      { kind: "same", text: ", " },
      { kind: "removed", text: "<b>" },
      { kind: "added", text: "<i>" },
      { kind: "same", text: "go" },
      { kind: "removed", text: "</b>" },
      { kind: "added", text: "</i>" },
    ]);
  });

  it("shows a first version as all added", () => {
    expect(diffWords("", "Bonjour")).toEqual([{ kind: "added", text: "Bonjour" }]);
  });

  it("returns the text unchanged when both versions match", () => {
    expect(diffWords("Bonjour", "Bonjour")).toEqual([{ kind: "same", text: "Bonjour" }]);
  });

  it("shows a rewritten phrase as one removal and one addition", () => {
    expect(diffWords("Le chat dort ici", "Le chien mange ici")).toEqual([
      { kind: "same", text: "Le " },
      { kind: "removed", text: "chat dort" },
      { kind: "added", text: "chien mange" },
      { kind: "same", text: " ici" },
    ]);
  });

  it("leaves punctuation out of a changed word when it knows the language", () => {
    expect(diffWords("Salut, Ada", "Bonjour, Ada", "fr")).toEqual([
      { kind: "removed", text: "Salut" },
      { kind: "added", text: "Bonjour" },
      { kind: "same", text: ", Ada" },
    ]);
  });

  it("compares text without spaces word by word", () => {
    const parts = diffWords("東京は大きい都市です", "大阪は大きい都市です", "ja");
    expect(parts).toEqual([
      { kind: "removed", text: "東京" },
      { kind: "added", text: "大阪" },
      { kind: "same", text: "は大きい都市です" },
    ]);
  });

  it("falls back to spaces for a code that is no language", () => {
    expect(diffWords("Salut, Ada", "Bonjour, Ada", "not_a_language")).toEqual([
      { kind: "removed", text: "Salut," },
      { kind: "added", text: "Bonjour," },
      { kind: "same", text: " Ada" },
    ]);
  });
});
