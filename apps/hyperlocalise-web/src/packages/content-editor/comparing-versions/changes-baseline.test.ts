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

import type { SavedVersion } from "@/packages/content-editor/viewing-activity/saved-version";

import { findChangesBaseline } from "./changes-baseline";

const ana: SavedVersion["actor"] = { kind: "user", displayName: "Ana", userId: "ana" };
const ben: SavedVersion["actor"] = { kind: "user", displayName: "Ben", userId: "ben" };
const machine: SavedVersion["actor"] = { kind: "agent", displayName: "AI", userId: null };

let next = 0;
function version(
  text: string,
  actor: SavedVersion["actor"],
  overrides: Partial<SavedVersion> = {},
): SavedVersion {
  next += 1;
  return {
    id: `revision-${next}`,
    text,
    status: "needs_review",
    provenance: actor.kind === "agent" ? "translation_job" : "manual",
    origin: actor.kind === "agent" ? "machine" : "human",
    operationId: null,
    restoredFromRevisionId: null,
    isCurrent: false,
    createdAt: "2026-12-24T09:00:00.000Z",
    actor,
    ...overrides,
  };
}

describe("findChangesBaseline", () => {
  it("compares with the text before the last person's edits, however often they saved", () => {
    const written = version("Salut", machine);
    const revisions = [
      version("Bonjour à tous", ana),
      version("Bonjour tous", ana),
      version("Bonjour", ana),
      written,
    ];
    expect(findChangesBaseline(revisions, "before_edits", "Bonjour à tous")).toBe(written);
  });

  it("does not take an approval of the same text for an edit", () => {
    const written = version("Salut", machine);
    const revisions = [
      version("Bonjour", ben, { status: "approved" }),
      version("Bonjour", ana),
      written,
    ];
    expect(findChangesBaseline(revisions, "before_edits", "Bonjour")).toBe(written);
  });

  it("skips an earlier version with the text the newest one went back to", () => {
    const changed = version("Bonjour", ben);
    const revisions = [version("Salut", ana), changed, version("Salut", machine)];
    expect(findChangesBaseline(revisions, "before_edits", "Salut")).toBe(changed);
  });

  it("compares with the version before when one person wrote them all", () => {
    const first = version("Salut", ana);
    expect(findChangesBaseline([version("Bonjour", ana), first], "before_edits", "Bonjour")).toBe(
      first,
    );
  });

  it("compares an unsaved edit of the only version with that version", () => {
    const only = version("Salut", ana);
    expect(findChangesBaseline([only], "before_edits", "Salut")).toBeNull();
    expect(findChangesBaseline([only], "before_edits", "Salut !")).toBe(only);
  });

  it("doesn't guess who wrote the text before when older versions are hidden", () => {
    const first = version("Salut", ana);
    const mine = [version("Bonjour", ana), first];
    expect(findChangesBaseline(mine, "before_edits", "Bonjour", true)).toBeNull();
    expect(findChangesBaseline([first], "before_edits", "Salut !", true)).toBeNull();
    const before = version("Allô", ben);
    expect(findChangesBaseline([...mine, before], "before_edits", "Bonjour", true)).toBe(before);
  });

  it("leaves out versions without text", () => {
    const revisions = [version("Bonjour", ana), version("", ben)];
    expect(findChangesBaseline(revisions, "before_edits", "Bonjour")).toBeNull();
    expect(findChangesBaseline([], "before_edits", "Bonjour")).toBeNull();
  });

  it("finds the newest approved and the newest machine text", () => {
    const approved = version("Bonjour", ana, { status: "approved" });
    const translated = version("Allô", machine);
    const revisions = [
      version("Coucou", ben),
      approved,
      translated,
      version("Salut", machine, { status: "approved" }),
    ];
    expect(findChangesBaseline(revisions, "approved", "Coucou")).toBe(approved);
    expect(findChangesBaseline(revisions, "machine", "Coucou")).toBe(translated);
    expect(findChangesBaseline([version("Coucou", ben)], "approved", "Coucou")).toBeNull();
    expect(findChangesBaseline([version("Coucou", ben)], "machine", "Coucou")).toBeNull();
  });
});
