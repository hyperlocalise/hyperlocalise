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
import { makeAutoObservable, observable, observableRef } from "mobx";

import type { ContentEditorLiveDrafts } from "./content-editor-live-sync";

/** One string in one language, in one file. */
export type ContentEditorCell = {
  sourcePath: string;
  targetLocale: string;
  segmentId: string;
};

/**
 * What became of a string under the person's hands:
 *
 * - `conflict`: their save was refused, because someone else saved first.
 * - `changed`: someone else saved while they have unsaved text.
 * - `deleted`: the string is gone.
 */
export type ContentEditorCellNotice = ContentEditorCell &
  (
    | { kind: "conflict"; theirs: string; changedBy: string; mutationId?: string; approve: boolean }
    | { kind: "changed"; theirs: string }
    | { kind: "deleted"; mutationId?: string }
  );

/** How long a string changed by someone else stays marked. */
export const CHANGE_HIGHLIGHT_MS = 2_000;

const cellKey = (segmentId: string, targetLocale: string) => `${segmentId}\0${targetLocale}`;

/** Live sync writes it; the translation inputs and the editor's header show it. */
export class ContentEditorConflictsStore {
  private readonly notices = observable.map<string, ContentEditorCellNotice>();
  private readonly highlights = observable.map<string, ReturnType<typeof setTimeout>>();
  private drafts: ContentEditorLiveDrafts | null = null;

  constructor() {
    makeAutoObservable<this, "drafts">(this, { drafts: observableRef });
  }

  setDrafts(drafts: ContentEditorLiveDrafts | null) {
    this.drafts = drafts;
  }

  /** The first notice about one of the strings an input saves to. */
  noticeOn(segmentIds: readonly string[], targetLocale: string) {
    for (const segmentId of segmentIds) {
      const notice = this.notices.get(cellKey(segmentId, targetLocale));
      if (notice) return notice;
    }
    return undefined;
  }

  get all(): readonly ContentEditorCellNotice[] {
    return [...this.notices.values()];
  }

  /** The person's text in a string that has not been saved. */
  unsavedText(cell: ContentEditorCell) {
    return this.drafts?.unsavedText?.(cell);
  }

  /**
   * Deleted strings with text that would be lost with them. The string may have left the list, so
   * the header shows these. Text the server refused is in its own list there.
   */
  get deletedWithText() {
    return this.all.flatMap((notice) => {
      const text = this.unsavedText(notice);
      return notice.kind === "deleted" && !notice.mutationId && text ? [{ notice, text }] : [];
    });
  }

  /** Forgets the text the person typed in a deleted string. */
  dismissDeleted(cell: ContentEditorCell) {
    this.drafts?.discard?.({ ...cell, savedText: "" });
    this.clear(cell.segmentId, cell.targetLocale);
  }

  show(notice: ContentEditorCellNotice) {
    this.notices.set(cellKey(notice.segmentId, notice.targetLocale), notice);
  }

  clear(segmentId: string, targetLocale: string) {
    this.notices.delete(cellKey(segmentId, targetLocale));
  }

  /** Marks a string whose text someone else has just replaced. */
  highlight(segmentId: string, targetLocale: string) {
    const key = cellKey(segmentId, targetLocale);
    clearTimeout(this.highlights.get(key));
    this.highlights.set(
      key,
      setTimeout(() => this.endHighlight(key), CHANGE_HIGHLIGHT_MS),
    );
  }

  isHighlighted(segmentIds: readonly string[], targetLocale: string) {
    return segmentIds.some((segmentId) => this.highlights.has(cellKey(segmentId, targetLocale)));
  }

  private endHighlight(key: string) {
    this.highlights.delete(key);
  }

  reset() {
    for (const timer of this.highlights.values()) clearTimeout(timer);
    this.highlights.clear();
    this.notices.clear();
  }
}
