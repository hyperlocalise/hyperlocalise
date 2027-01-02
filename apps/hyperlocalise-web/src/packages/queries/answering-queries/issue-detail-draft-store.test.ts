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

import type { IssueDetailIssue } from "./issue-detail";
import type { IssueSheetColumn } from "./issue-sheet-column-types";
import { IssueDetailDraftStore } from "./issue-detail-draft-store";

function createIssue(overrides?: Partial<IssueDetailIssue>): IssueDetailIssue {
  return {
    id: "issue_1",
    identifier: "TEST-1",
    title: "Needs context",
    description: "Original description",
    issueType: "general_question",
    status: "open",
    targetLocale: null,
    sourcePath: null,
    segmentId: null,
    translationKeyId: null,
    linkedCommentId: null,
    linkedAgentRunId: null,
    linkKind: null,
    linkLabel: null,
    linkUrl: null,
    templateKey: null,
    assigneeUserId: null,
    reporter: null,
    assignee: null,
    key: null,
    sourceText: null,
    createdAt: "2026-07-21T00:00:00.000Z",
    updatedAt: "2026-07-21T00:00:00.000Z",
    resolvedAt: null,
    values: { owner_note: "Keep the brand voice." },
    isWatching: false,
    ...overrides,
  };
}

function createColumn(overrides?: Partial<IssueSheetColumn>): IssueSheetColumn {
  return {
    id: "col_notes",
    key: "notes",
    label: "Notes",
    layer: "custom",
    type: "text",
    config: {},
    sortOrder: 1,
    hidden: false,
    icon: null,
    ...overrides,
  };
}

describe("a text that two people change at once", () => {
  const original = createIssue();
  const theirs = createIssue({ description: "Theirs" });
  const writing = (text = "Mine") => {
    const store = new IssueDetailDraftStore();
    store.syncIssue(original);
    store.syncCustomColumns(original, []);
    store.setDescriptionDraft(text);
    return store;
  };
  const isOpen = (store: IssueDetailDraftStore, issue = theirs) =>
    store.isChangedMeanwhile(issue, "description");

  it("asks before it saves over a newer text, and names the text it read", () => {
    const store = writing();
    expect(isOpen(store, original)).toBe(false);
    expect(store.buildSavePlan(original, [])).toMatchObject({
      issueUpdates: { description: "Mine", baseDescription: original.description },
    });
    store.syncIssue(theirs);
    expect(isOpen(store)).toBe(true);
    expect(store.isChangedMeanwhile(theirs, "title")).toBe(false);
    expect(store.buildSavePlan(theirs, [])).toEqual({ ok: false, error: "text_changed" });
    expect(store.textChange("description", theirs.description)).toEqual({
      description: "Mine",
      baseDescription: "Theirs",
    });
  });

  it("doesn't ask when nothing was typed, or the same was", () => {
    const idle = writing(original.description);
    idle.syncIssue(theirs);
    expect(idle.descriptionDraft).toBe("Theirs");
    expect(isOpen(idle)).toBe(false);
    const same = writing("Theirs ");
    same.syncIssue(theirs);
    expect(isOpen(same)).toBe(false);
  });

  it("goes on from the person's own saved text", () => {
    const store = writing();
    const saved = createIssue({ description: "Mine" });
    store.syncIssue(saved);
    store.setDescriptionDraft("Mine, longer");
    store.syncIssue(createIssue({ description: "Mine", status: "resolved" }));
    expect(isOpen(store, saved)).toBe(false);
    expect(store.textChange("description").baseDescription).toBe("Mine");
  });

  it("knows the person's own text when they typed on while it was being saved", () => {
    const store = writing();
    store.textChange("description");
    store.setDescriptionDraft("Mine, longer");
    const saved = createIssue({ description: "Mine" });
    store.syncIssue(saved);
    expect(isOpen(store, saved)).toBe(false);
  });

  it.each(["Mine", ""])("asks after live sync refused %j, which it had shown as saved", (text) => {
    const store = writing(text);
    const change = store.textChange("description");
    store.syncIssue(createIssue({ description: text }));
    store.syncIssue(theirs);
    store.restoreRefused(change);
    store.syncIssue(createIssue({ description: "Theirs", status: "resolved" }));
    expect(store.descriptionDraft).toBe(text);
    expect(isOpen(store)).toBe(true);
  });

  it("gives the dropped text back, until the person types again", () => {
    const store = writing();
    store.syncIssue(theirs);
    store.takeTheirs(theirs, "description");
    expect(store.descriptionDraft).toBe("Theirs");
    expect(isOpen(store)).toBe(false);
    store.undoTakeTheirs();
    expect(store.descriptionDraft).toBe("Mine");
    expect(isOpen(store)).toBe(true);
    store.takeTheirs(theirs, "description");
    store.setDescriptionDraft("Theirs, and more");
    expect(store.replacedDraft).toBeNull();
  });
});

describe("IssueDetailDraftStore", () => {
  it.each(["before", "after"])(
    "puts refused text back when the refusal comes %s the old text",
    (order) => {
      const columns = [createColumn()];
      const store = new IssueDetailDraftStore();
      const show = (overrides?: Partial<IssueDetailIssue>) => {
        const issue = createIssue(overrides);
        store.syncIssue(issue);
        store.syncCustomColumns(issue, columns);
      };
      const text = { title: "New title", description: "New text" };
      const values = { owner_note: "New note", notes: "New value" };
      show();
      store.setTitleDraft(text.title);
      store.setDescriptionDraft(text.description);
      store.setOwnerNoteDraft(values.owner_note);
      store.setCustomColumnDraft("notes", values.notes);
      // Live sync shows the edit at once.
      show({ ...text, values });
      if (order === "before") store.restoreRefused({ ...text, values });
      show();
      if (order === "after") store.restoreRefused({ ...text, values });
      // Any later news about the query.
      show({ status: "resolved" });

      expect(store.titleDraft).toBe(text.title);
      expect(store.descriptionDraft).toBe(text.description);
      expect(store.ownerNoteDraft).toBe(values.owner_note);
      expect(store.customColumnDrafts.notes).toBe(values.notes);
    },
  );

  it("does not replace what was typed after a refused change", () => {
    const store = new IssueDetailDraftStore();
    store.syncIssue(createIssue());
    store.setTitleDraft("Typed later");
    store.restoreRefused({ title: "Refused" });
    expect(store.titleDraft).toBe("Typed later");
  });

  it("hydrates drafts from a new issue and reports clean until the user edits", () => {
    const store = new IssueDetailDraftStore();
    const issue = createIssue();
    const columns = [createColumn()];

    store.syncIssue(issue);
    store.syncCustomColumns(issue, columns);

    expect(store.titleDraft).toBe("Needs context");
    expect(store.ownerNoteDraft).toBe("Keep the brand voice.");
    expect(store.customColumnDrafts.notes).toBe("");
    expect(store.reportDirty(issue, columns)).toBe(false);
    expect(store.isHandleDirty(issue, columns)).toBe(false);

    store.setTitleDraft("Needs more context");
    expect(store.reportDirty(issue, columns)).toBe(true);
    expect(store.isHandleDirty(issue, columns)).toBe(true);
  });

  it("keeps local edits when the same issue refreshes from the server", () => {
    const store = new IssueDetailDraftStore();
    const issue = createIssue();
    const columns = [createColumn({ key: "notes" })];

    store.syncIssue(issue);
    store.syncCustomColumns(issue, columns);
    store.setTitleDraft("Edited title");
    store.setCustomColumnDraft("notes", "Local note");
    store.reportDirty(issue, columns);

    const refreshed = createIssue({
      title: "Server title",
      values: { owner_note: "Keep the brand voice.", notes: "Server note" },
    });
    store.syncIssue(refreshed);
    store.syncCustomColumns(refreshed, columns);

    expect(store.titleDraft).toBe("Edited title");
    expect(store.customColumnDrafts.notes).toBe("Local note");
    expect(store.ownerNoteDraft).toBe("Keep the brand voice.");
  });

  it("resets drafts when switching issues and ignores handle dirty until hydrated", () => {
    const store = new IssueDetailDraftStore();
    const first = createIssue();
    const columns = [createColumn()];

    store.syncIssue(first);
    store.syncCustomColumns(first, columns);
    expect(store.reportDirty(first, columns)).toBe(false);
    store.setTitleDraft("Edited");
    expect(store.reportDirty(first, columns)).toBe(true);
    expect(store.isHandleDirty(first, columns)).toBe(true);

    const second = createIssue({ id: "issue_2", title: "Second issue", values: {} });
    store.syncIssue(second);
    store.syncCustomColumns(second, columns);

    expect(store.titleDraft).toBe("Second issue");
    expect(store.hydratedIssueId).toBeNull();
    expect(store.isHandleDirty(second, columns)).toBe(false);
    expect(store.reportDirty(second, columns)).toBe(false);
    expect(store.hydratedIssueId).toBe("issue_2");
  });

  it("builds a save plan from dirty fields and rejects a blank title", () => {
    const store = new IssueDetailDraftStore();
    const issue = createIssue();
    const columns = [createColumn()];

    store.syncIssue(issue);
    store.syncCustomColumns(issue, columns);
    store.setTitleDraft("   ");
    expect(store.buildSavePlan(issue, columns)).toEqual({ ok: false, error: "title_required" });

    store.setTitleDraft("Updated title");
    store.setDescriptionDraft("Updated description");
    store.setOwnerNoteDraft("Updated note");
    store.setCustomColumnDraft("notes", "Column note");

    expect(store.buildSavePlan(issue, columns)).toEqual({
      ok: true,
      issueUpdates: {
        baseTitle: "Needs context",
        baseDescription: "Original description",
        title: "Updated title",
        description: "Updated description",
      },
      ownerNote: "Updated note",
      customColumns: [{ columnKey: "notes", value: "Column note" }],
    });
  });

  it("discards only custom-column drafts and suppresses auto-save", () => {
    const store = new IssueDetailDraftStore();
    const issue = createIssue({ values: { owner_note: "Keep the brand voice.", notes: "Saved" } });
    const columns = [createColumn()];

    store.syncIssue(issue);
    store.syncCustomColumns(issue, columns);
    store.setTitleDraft("Keep this title");
    store.setCustomColumnDraft("notes", "Unsaved");

    store.discardCustomColumnDrafts(issue, columns);
    expect(store.suppressAutoSave).toBe(true);
    expect(store.titleDraft).toBe("Keep this title");
    expect(store.customColumnDrafts.notes).toBe("Saved");
  });
});
