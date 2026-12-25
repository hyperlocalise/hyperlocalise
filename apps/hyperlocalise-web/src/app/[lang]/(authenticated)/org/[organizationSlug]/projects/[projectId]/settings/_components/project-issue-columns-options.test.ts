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
  type ChoiceDraft,
  choiceDrafts,
  choiceProblems,
  optionsFromDrafts,
} from "./project-issue-columns-options";

const existing = [
  { id: "s24", label: "Sprint 24", color: "blue" },
  { id: "backlog", label: "Backlog", color: "slate" },
];
const added = (label: string): ChoiceDraft => ({ key: `new ${label}`, label });

describe("project-issue-columns-options", () => {
  it("saves untouched choices as they were", () => {
    expect(optionsFromDrafts(choiceDrafts(existing))).toEqual(existing);
  });

  it("keeps the id and color of a renamed choice", () => {
    const [sprint, backlog] = choiceDrafts(existing);
    expect(optionsFromDrafts([{ ...sprint, label: " Sprint 25 " }, backlog])).toEqual([
      { id: "s24", label: "Sprint 25", color: "blue" },
      { id: "backlog", label: "Backlog", color: "slate" },
    ]);
  });

  it("doesn't give the id of a removed choice to the one that is added", () => {
    const [sprint] = choiceDrafts(existing);
    expect(optionsFromDrafts([sprint, added("Blocked")])).toEqual([
      { id: "s24", label: "Sprint 24", color: "blue" },
      { id: "Blocked", label: "Blocked" },
    ]);
  });

  it("gives a new choice an id of its own", () => {
    const drafts = choiceDrafts([{ id: "Backlog", label: "Backlog" }]);
    expect(optionsFromDrafts([{ ...drafts[0], label: "Later" }, added("Backlog")])).toEqual([
      { id: "Backlog", label: "Later" },
      { id: "Backlog 2", label: "Backlog" },
    ]);
  });

  it("leaves out a new line that is empty", () => {
    expect(optionsFromDrafts([...choiceDrafts(existing), added(" ")])).toEqual(existing);
  });

  it("finds choices without a name and names used twice", () => {
    const [sprint, backlog] = choiceDrafts(existing);
    expect(
      choiceProblems([{ ...sprint, label: "" }, backlog, added("backlog"), added("")]),
    ).toEqual(
      new Map([
        ["s24", "empty"],
        ["new backlog", "repeated"],
      ]),
    );
  });
});
