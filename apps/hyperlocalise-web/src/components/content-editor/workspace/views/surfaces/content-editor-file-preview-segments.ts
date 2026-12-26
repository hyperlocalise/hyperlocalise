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
import type { PreviewSegmentCandidate } from "@/packages/strings/describing-strings/string-in-page";

/** A row of the file, with what was last saved for it. Typing does not change it. */
export type SavedSegmentTranslation = {
  id: string;
  sourceText: string;
  /** Missing until the row's translation has loaded. */
  saved?: { text: string; status: string };
};

/**
 * Counts saves to the rows of a file, so a preview written from them loads again. A row
 * loading for the first time is not a save, and neither is typing. Calling `update` again
 * with the same rows returns the same revision.
 *
 * A row that gets the text the preview itself saved is not counted either: the preview has that
 * text already, and loading it again would drop its open suggestions, its undo history and the
 * place of the caret.
 */
export class SavedTranslationsTracker {
  private readonly seen = new Map<string, string>();
  private readonly fromPreview = new Map<string, string>();
  private revision = 0;

  /** Call before the preview saves a row, with the text it saves. */
  savedFromPreview(id: string, text: string) {
    this.fromPreview.set(id, text);
  }

  update(rows: readonly SavedSegmentTranslation[]): number {
    let changed = false;
    for (const row of rows) {
      if (!row.saved) {
        continue;
      }
      const value = `${row.saved.status}\u0000${row.saved.text}`;
      const previous = this.seen.get(row.id);
      const isShown = this.fromPreview.get(row.id) === row.saved.text;
      if (previous !== undefined && previous !== value && !isShown) {
        changed = true;
      }
      this.seen.set(row.id, value);
    }
    if (changed) {
      this.revision += 1;
    }
    return this.revision;
  }
}

/** The rows a click in the preview can point to: the saved translation, then the source. */
export function previewSegmentCandidates(
  rows: readonly SavedSegmentTranslation[],
): PreviewSegmentCandidate[] {
  return rows.map((row) => ({
    id: row.id,
    texts: row.saved?.text ? [row.saved.text, row.sourceText] : [row.sourceText],
  }));
}
