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
} from "./live-sync/content-editor-conflicts-store";
import type { ContentEditorLiveDrafts } from "./live-sync/content-editor-live-sync";

/**
 * Shows the newer text next to the person's own after a save was refused, in an editor without
 * live sync, such as one on a TMS project. With live sync, `ContentEditorLiveSync` does this.
 */
export class ContentEditorRefusedSaves {
  readonly conflicts = new ContentEditorConflictsStore();
  private drafts: ContentEditorLiveDrafts | null = null;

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

  show(cell: ContentEditorCell, theirs: string, approve: boolean) {
    if (!this.drafts?.isDirty(cell.segmentId, cell.targetLocale)) return;
    this.conflicts.show({ ...cell, kind: "conflict", theirs, changedBy: "", approve });
  }

  /** Drops the person's text for the translation someone else saved. */
  takeTheirs(notice: Extract<ContentEditorCellNotice, { theirs: string }>) {
    const { sourcePath, targetLocale, segmentId, theirs } = notice;
    this.drafts?.discard?.({ sourcePath, targetLocale, segmentId, savedText: theirs });
    this.conflicts.clear(segmentId, targetLocale);
  }
}

export const ContentEditorRefusedSavesContext = createContext<ContentEditorRefusedSaves | null>(
  null,
);

/** Null where live sync shows refused saves instead. */
export const useContentEditorRefusedSaves = () => useContext(ContentEditorRefusedSavesContext);
