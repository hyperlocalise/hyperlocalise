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

import type { ContentEditorLiveDrafts } from "./live-editing";
import { ContentEditorTypedOver } from "./typed-over";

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
    | {
        kind: "conflict";
        theirs: string;
        /** The other text is approved already. */
        isApproved?: boolean;
        /** Empty when it is not known who saved first. */
        changedBy: string;
        mutationId?: string;
        approve: boolean;
        /** For a save to several identical strings: how many of them someone else changed. */
        copies?: { changed: number; total: number };
        /** For the same: every text the person has been shown, which a new save may replace. */
        seenTexts?: readonly string[];
      }
    | { kind: "changed"; theirs: string }
    | { kind: "deleted"; mutationId?: string }
  );

const cellKey = (segmentId: string, targetLocale: string) => `${segmentId}\0${targetLocale}`;

/** Live sync writes it; the translation inputs and the editor's header show it. */
export class ContentEditorConflictsStore {
  private readonly notices = observable.map<string, ContentEditorCellNotice>();
  private readonly highlights = observable.set<string>();
  private drafts: ContentEditorLiveDrafts | null = null;
  /** The source texts that unsaved translations were typed over. */
  readonly typedOver = new ContentEditorTypedOver((segmentId) =>
    this.drafts?.sourceText?.(segmentId),
  );

  constructor() {
    makeAutoObservable<this, "drafts">(this, { drafts: observableRef, typedOver: false });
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

  /** Whether something about one of these strings waits for the person to decide. */
  needsChoice(segmentIds: readonly string[], targetLocale: string) {
    if (this.noticeOn(segmentIds, targetLocale)) return "text" as const;
    return this.typedOver.changeOn(segmentIds, targetLocale) ? ("source" as const) : undefined;
  }

  get all(): readonly ContentEditorCellNotice[] {
    return [...this.notices.values()];
  }

  /** The person's text in a string that has not been saved. */
  unsavedText(cell: ContentEditorCell) {
    return this.drafts?.unsavedText?.(cell);
  }

  /** The saved translation that the person's text was typed over, whatever has been read since. */
  typedOverText(cell: ContentEditorCell) {
    return this.drafts?.typedOverText?.(cell);
  }

  /** Puts text the person gave up for someone else's back in its field. */
  restoreText(cell: ContentEditorCell, text: string, savedText: string) {
    const { sourcePath, targetLocale, segmentId } = cell;
    return (
      this.drafts?.restore?.({ sourcePath, targetLocale, segmentId, text, savedText }) ?? false
    );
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
  startHighlight(segmentId: string, targetLocale: string) {
    this.highlights.add(cellKey(segmentId, targetLocale));
  }

  endHighlight(segmentId: string, targetLocale: string) {
    this.highlights.delete(cellKey(segmentId, targetLocale));
  }

  isHighlighted(segmentIds: readonly string[], targetLocale: string) {
    return segmentIds.some((segmentId) => this.highlights.has(cellKey(segmentId, targetLocale)));
  }

  reset() {
    this.highlights.clear();
    this.notices.clear();
  }
}
