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
import { makeAutoObservable } from "mobx";

import type { IssueDetailIssue } from "./issue-detail";
import {
  areCustomColumnDraftsDirty,
  buildCustomColumnDrafts,
  customColumnValueFromIssue,
  isDraftableCustomColumn,
  reconcileSameIssueCustomColumnDrafts,
} from "./issue-sheet-column-utils";
import type { IssueSheetColumn } from "./issue-sheet-column-types";

export type IssueDraftBaseline = {
  issueId: string;
  /** Null after the server refused the draft: it is not what is saved, whatever it says. */
  title: string | null;
  description: string | null;
  ownerNote: string;
};

/** The texts of a query that two people may change at once. */
export type IssueTextField = "title" | "description";

const DRAFT_OF = { title: "titleDraft", description: "descriptionDraft" } as const;
const BASE_OF = { title: "baseTitle", description: "baseDescription" } as const;

/** The server trims what it saves, so space at the ends is no other text. */
const isSameText = (a: string, b: string) => a.trim() === b.trim();

/** A new title or description, and the text its writer started from. */
export type IssueTextChange = {
  title?: string;
  description?: string;
  baseTitle?: string;
  baseDescription?: string;
};

export type IssueDraftSavePlan =
  | { ok: false; error: "title_required" | "text_changed" }
  | {
      ok: true;
      issueUpdates: Record<string, unknown>;
      ownerNote: string | null;
      customColumns: Array<{ columnKey: string; value: string }>;
    };

export function ownerNoteFromIssue(issue: IssueDetailIssue) {
  return typeof issue.values.owner_note === "string" ? issue.values.owner_note : "";
}

export function isIssueDraftDirty(
  issue: IssueDetailIssue,
  titleDraft: string,
  descriptionDraft: string,
  ownerNoteDraft: string,
  customColumnDrafts: Record<string, string>,
  detailColumns: IssueSheetColumn[],
) {
  return (
    titleDraft.trim() !== issue.title ||
    descriptionDraft !== issue.description ||
    ownerNoteDraft !== ownerNoteFromIssue(issue) ||
    areCustomColumnDraftsDirty(issue, detailColumns, customColumnDrafts)
  );
}

export class IssueDetailDraftStore {
  titleDraft = "";
  descriptionDraft = "";
  ownerNoteDraft = "";
  customColumnDrafts: Record<string, string> = {};
  isDeleteOpen = false;
  suppressAutoSave = false;
  hydratedIssueId: string | null = null;
  baseline: IssueDraftBaseline | null = null;
  /** What each draft was started from. A save names it, so that it can't replace a newer text. */
  startedFrom: Record<IssueTextField, string> = { title: "", description: "" };
  /** What was last sent to be saved, to know this person's own text when it comes back. */
  private sent: Partial<Record<IssueTextField, string>> = {};
  /** The draft that someone gave up for the text another person saved, until they go on. */
  replacedDraft: { field: IssueTextField; draft: string; startedFrom: string } | null = null;
  customColumnBaseline: { issueId: string; drafts: Record<string, string> } | null = null;

  constructor() {
    makeAutoObservable(this, {}, { autoBind: true });
  }

  setTitleDraft(titleDraft: string) {
    this.titleDraft = titleDraft;
    this.forgetReplaced("title");
  }

  setDescriptionDraft(descriptionDraft: string) {
    this.descriptionDraft = descriptionDraft;
    this.forgetReplaced("description");
  }

  private forgetReplaced(field: IssueTextField) {
    if (this.replacedDraft?.field === field) this.replacedDraft = null;
  }

  /** Whether someone else saved another text since this person started on theirs. */
  isChangedMeanwhile(issue: IssueDetailIssue, field: IssueTextField) {
    return (
      this.baseline?.issueId === issue.id &&
      !isSameText(this[DRAFT_OF[field]], issue[field]) &&
      !isSameText(this.startedFrom[field], issue[field])
    );
  }

  /** The change that saves a draft, over `base` or else over the text it was started from. */
  textChange(field: IssueTextField, base = this.startedFrom[field]): IssueTextChange {
    const draft = this[DRAFT_OF[field]];
    this.sent[field] = draft;
    return { [field]: field === "title" ? draft.trim() : draft, [BASE_OF[field]]: base };
  }

  /** Drops the draft for the text that someone else saved. */
  takeTheirs(issue: IssueDetailIssue, field: IssueTextField) {
    this.replacedDraft = {
      field,
      draft: this[DRAFT_OF[field]],
      startedFrom: this.startedFrom[field],
    };
    this[DRAFT_OF[field]] = issue[field];
    this.startedFrom[field] = issue[field];
  }

  /** Puts the dropped draft back. The choice between the two texts is open again then. */
  undoTakeTheirs() {
    if (!this.replacedDraft) return;
    const { field, draft, startedFrom } = this.replacedDraft;
    this[DRAFT_OF[field]] = draft;
    this.startedFrom[field] = startedFrom;
    this.replacedDraft = null;
  }

  setOwnerNoteDraft(ownerNoteDraft: string) {
    this.ownerNoteDraft = ownerNoteDraft;
  }

  setCustomColumnDraft(columnKey: string, value: string) {
    this.customColumnDrafts = {
      ...this.customColumnDrafts,
      [columnKey]: value,
    };
  }

  setDeleteOpen(isDeleteOpen: boolean) {
    this.isDeleteOpen = isDeleteOpen;
  }

  beginCloseConfirm() {
    this.suppressAutoSave = true;
  }

  endCloseConfirm() {
    this.suppressAutoSave = false;
  }

  syncIssue(issue: IssueDetailIssue | undefined) {
    if (!issue) {
      return;
    }

    const ownerNote = ownerNoteFromIssue(issue);
    const baseline = this.baseline;

    if (!baseline || baseline.issueId !== issue.id) {
      this.hydratedIssueId = null;
      this.baseline = {
        issueId: issue.id,
        title: issue.title,
        description: issue.description,
        ownerNote,
      };
      this.titleDraft = issue.title;
      this.descriptionDraft = issue.description;
      this.ownerNoteDraft = ownerNote;
      this.startedFrom = { title: issue.title, description: issue.description };
      this.sent = {};
      this.replacedDraft = null;
      return;
    }

    for (const field of ["title", "description"] as const) {
      const draft = DRAFT_OF[field];
      if (this[draft] === baseline[field]) {
        this[draft] = issue[field];
        this.startedFrom[field] = issue[field];
      } else if (
        isSameText(this[draft], issue[field]) ||
        (this.sent[field] !== undefined && isSameText(this.sent[field], issue[field]))
      ) {
        this.startedFrom[field] = issue[field];
      }
    }
    if (this.ownerNoteDraft === baseline.ownerNote) {
      this.ownerNoteDraft = ownerNote;
    }
    this.baseline = {
      issueId: issue.id,
      title: issue.title,
      description: issue.description,
      ownerNote,
    };
  }

  /**
   * Puts back text that the server refused. The page showed it as saved for a moment, so it may be
   * gone from the draft by now. It leaves a draft alone that the person has changed since.
   */
  restoreRefused({
    title,
    description,
    baseTitle,
    baseDescription,
    values = {},
  }: IssueTextChange & {
    /** By column key. */
    values?: Readonly<Record<string, string>>;
  }) {
    const { baseline, customColumnBaseline } = this;
    // This baseline is not what is saved, so the next sync keeps the draft.
    if (baseline) {
      if (title && this.titleDraft === baseline.title) {
        this.titleDraft = title;
        this.startedFrom.title = baseTitle ?? this.startedFrom.title;
        baseline.title = null;
      }
      if (description !== undefined && this.descriptionDraft === baseline.description) {
        this.descriptionDraft = description;
        this.startedFrom.description = baseDescription ?? this.startedFrom.description;
        baseline.description = null;
      }
      if (values.owner_note && this.ownerNoteDraft === baseline.ownerNote) {
        this.ownerNoteDraft = values.owner_note;
        baseline.ownerNote = "";
      }
    }
    if (!customColumnBaseline) return;
    for (const [key, text] of Object.entries(values)) {
      if (!text || this.customColumnDrafts[key] === undefined) continue;
      if (this.customColumnDrafts[key] !== customColumnBaseline.drafts[key]) continue;
      this.customColumnDrafts = { ...this.customColumnDrafts, [key]: text };
      customColumnBaseline.drafts = { ...customColumnBaseline.drafts, [key]: "" };
    }
  }

  syncCustomColumns(issue: IssueDetailIssue | undefined, detailColumns: IssueSheetColumn[]) {
    if (!issue) {
      this.hydratedIssueId = null;
      this.customColumnDrafts = {};
      this.customColumnBaseline = null;
      return;
    }

    const draftableColumns = detailColumns.filter(isDraftableCustomColumn);
    const baseline = this.customColumnBaseline;

    if (!baseline || baseline.issueId !== issue.id) {
      this.hydratedIssueId = null;
      const drafts = buildCustomColumnDrafts(issue, draftableColumns);
      this.customColumnBaseline = { issueId: issue.id, drafts };
      this.customColumnDrafts = drafts;
      return;
    }

    const reconciled = reconcileSameIssueCustomColumnDrafts(
      issue,
      draftableColumns,
      baseline.drafts,
      this.customColumnDrafts,
    );
    this.customColumnBaseline = { issueId: issue.id, drafts: reconciled.nextBaselineDrafts };
    this.customColumnDrafts = reconciled.nextDrafts;
  }

  isHydrated(issue: IssueDetailIssue, detailColumns: IssueSheetColumn[]) {
    const draftableColumns = detailColumns.filter(isDraftableCustomColumn);
    const customColumnDraftsInitialized = draftableColumns.every((column) =>
      Object.hasOwn(this.customColumnDrafts, column.key),
    );
    const baseline = this.baseline;
    const customColumnBaseline = this.customColumnBaseline;

    return (
      customColumnDraftsInitialized &&
      (this.hydratedIssueId === issue.id ||
        (baseline?.issueId === issue.id &&
          customColumnBaseline?.issueId === issue.id &&
          this.titleDraft === baseline.title &&
          this.descriptionDraft === baseline.description &&
          this.ownerNoteDraft === baseline.ownerNote &&
          draftableColumns.every(
            (column) =>
              this.customColumnDrafts[column.key] === customColumnBaseline.drafts[column.key],
          )))
    );
  }

  isDirty(issue: IssueDetailIssue, detailColumns: IssueSheetColumn[]) {
    return isIssueDraftDirty(
      issue,
      this.titleDraft,
      this.descriptionDraft,
      this.ownerNoteDraft,
      this.customColumnDrafts,
      detailColumns,
    );
  }

  markHydrated(issueId: string) {
    this.hydratedIssueId = issueId;
  }

  reportDirty(issue: IssueDetailIssue | undefined, detailColumns: IssueSheetColumn[]) {
    if (!issue) {
      this.hydratedIssueId = null;
      return false;
    }
    if (!this.isHydrated(issue, detailColumns)) {
      return false;
    }
    this.hydratedIssueId = issue.id;
    return this.isDirty(issue, detailColumns);
  }

  isHandleDirty(issue: IssueDetailIssue | undefined, detailColumns: IssueSheetColumn[]) {
    if (!issue || this.hydratedIssueId !== issue.id) {
      return false;
    }
    return this.isDirty(issue, detailColumns);
  }

  discardCustomColumnDrafts(issue: IssueDetailIssue, detailColumns: IssueSheetColumn[]) {
    this.suppressAutoSave = true;
    const drafts = buildCustomColumnDrafts(issue, detailColumns);
    this.customColumnBaseline = { issueId: issue.id, drafts };
    this.customColumnDrafts = drafts;
  }

  buildSavePlan(issue: IssueDetailIssue, detailColumns: IssueSheetColumn[]): IssueDraftSavePlan {
    const nextTitle = this.titleDraft.trim();
    if (nextTitle === "") {
      return { ok: false, error: "title_required" };
    }

    if (this.isChangedMeanwhile(issue, "title") || this.isChangedMeanwhile(issue, "description")) {
      return { ok: false, error: "text_changed" };
    }

    const issueUpdates: Record<string, unknown> = {};
    if (nextTitle !== issue.title) {
      Object.assign(issueUpdates, this.textChange("title"));
    }
    if (this.descriptionDraft !== issue.description) {
      Object.assign(issueUpdates, this.textChange("description"));
    }

    const nextOwnerNote = this.ownerNoteDraft;
    const ownerNote = nextOwnerNote !== ownerNoteFromIssue(issue) ? nextOwnerNote : null;
    const customColumns: Array<{ columnKey: string; value: string }> = [];
    for (const column of detailColumns.filter(isDraftableCustomColumn)) {
      const draft = this.customColumnDrafts[column.key];
      if (draft === undefined || draft === customColumnValueFromIssue(issue, column.key)) {
        continue;
      }
      customColumns.push({ columnKey: column.key, value: draft });
    }

    return { ok: true, issueUpdates, ownerNote, customColumns };
  }
}
