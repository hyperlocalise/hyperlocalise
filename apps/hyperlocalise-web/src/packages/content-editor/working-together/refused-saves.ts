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
import { createContext, useContext } from "react";

import {
  ContentEditorConflictsStore,
  type ContentEditorCell,
  type ContentEditorCellNotice,
} from "./conflicts-store";
import type { ContentEditorLiveDrafts } from "./live-editing";
import type { ContentEditorSourceChange } from "./typed-over";

type Conflict = Extract<ContentEditorCellNotice, { kind: "conflict" }>;

/**
 * Saves a string's text again the way the editor does, with its checks. Resolves false when the
 * server refused it for a newer change, which has its own note by then.
 */
export type ContentEditorSaveAgain = (
  cell: ContentEditorCell,
  save: {
    text: string;
    approve: boolean;
    reportedChecks?: ReturnType<NonNullable<ContentEditorLiveDrafts["reportedChecks"]>>;
  },
) => Promise<boolean>;

/**
 * Shows the newer text next to the person's own after a save was refused, in an editor without
 * live sync, such as one on a TMS project. With live sync, `ContentEditorLiveSync` does this.
 */
export class ContentEditorRefusedSaves {
  readonly conflicts = new ContentEditorConflictsStore();
  private drafts: ContentEditorLiveDrafts | null = null;
  private saveAgain: ContentEditorSaveAgain | null = null;
  private refreshRow: ((segmentId: string) => void) | undefined;

  /** `refreshRow` reads a row again whose identical strings turned out to differ. */
  attachSave(saveAgain: ContentEditorSaveAgain, refreshRow?: (segmentId: string) => void) {
    this.saveAgain = saveAgain;
    this.refreshRow = refreshRow;
    return () => {
      if (this.saveAgain !== saveAgain) return;
      this.saveAgain = null;
      this.refreshRow = undefined;
    };
  }

  attachDrafts(drafts: ContentEditorLiveDrafts) {
    this.drafts = drafts;
    this.conflicts.setDrafts(drafts);
    // A row stops being dirty once its text is saved or dropped, which settles its notice.
    const unsubscribe = drafts.subscribe(() => {
      for (const { segmentId, targetLocale } of this.conflicts.all) {
        if (!drafts.isDirty(segmentId, targetLocale)) this.conflicts.clear(segmentId, targetLocale);
      }
    });
    return () => {
      unsubscribe();
      if (this.drafts !== drafts) return;
      this.drafts = null;
      this.conflicts.setDrafts(null);
      this.conflicts.reset();
    };
  }

  show(
    cell: ContentEditorCell,
    conflict: Pick<Conflict, "theirs" | "changedBy" | "approve"> &
      Partial<Pick<Conflict, "isApproved" | "copies" | "seenTexts">>,
  ) {
    if (!this.drafts?.isDirty(cell.segmentId, cell.targetLocale)) return;
    this.conflicts.show({ ...cell, ...conflict, kind: "conflict" });
  }

  /**
   * Saves the person's text over someone else's, which they have seen. Resolves false when there
   * was nothing to save, and rejects when a check stops it.
   */
  async keepMine(notice: ContentEditorCellNotice) {
    return notice.kind === "conflict" ? await this.save(notice, notice.approve) : false;
  }

  /** The person's text fits the changed source. Saves it when a save was refused for that. */
  async keepOverSource(change: ContentEditorSourceChange) {
    this.conflicts.typedOver.accept(change);
    return change.refused ? await this.save(change, change.refused.approve) : true;
  }

  private async save({ sourcePath, targetLocale, segmentId }: ContentEditorCell, approve: boolean) {
    const cell = { sourcePath, targetLocale, segmentId };
    const text = this.drafts?.unsavedText?.(cell);
    if (text === undefined || !this.saveAgain) return false;
    const isSaved = await this.saveAgain(cell, {
      text,
      approve,
      reportedChecks: this.drafts?.reportedChecks?.(cell),
    });
    // Something else changed since, which the string asks about in its turn.
    if (!isSaved) return true;
    // Typing went on while the text was saved.
    if (this.drafts?.unsavedText?.(cell) === text) {
      this.drafts.discard?.({ ...cell, savedText: text });
    }
    this.conflicts.clear(segmentId, targetLocale);
    return true;
  }

  /** Drops the person's text for the translation someone else saved. */
  takeTheirs(notice: Extract<ContentEditorCellNotice, { theirs: string }>) {
    const { sourcePath, targetLocale, segmentId, theirs } = notice;
    this.drafts?.discard?.({ sourcePath, targetLocale, segmentId, savedText: theirs });
    this.conflicts.clear(segmentId, targetLocale);
    if (notice.kind === "conflict" && notice.copies) this.refreshRow?.(segmentId);
  }
}

export const ContentEditorRefusedSavesContext = createContext<ContentEditorRefusedSaves | null>(
  null,
);

/** Null where live sync shows refused saves instead. */
export const useContentEditorRefusedSaves = () => useContext(ContentEditorRefusedSavesContext);
