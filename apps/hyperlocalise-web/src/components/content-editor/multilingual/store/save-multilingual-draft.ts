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
import type { MultilingualDraft } from "./content-editor-multilingual-drafts-store";

/**
 * Writes the draft's text. Writes for one cell never overlap: a save asked for while another is
 * under way returns at once, and the one under way writes the newest text when it is done.
 */
export async function saveMultilingualDraft(
  draft: MultilingualDraft,
  write: (text: string) => Promise<void>,
) {
  if (!draft.requestSave()) return;
  try {
    let text = draft.startNextWrite();
    while (text !== null) {
      await write(text);
      draft.finishWrite(text);
      text = draft.startNextWrite();
    }
    draft.finishSave();
  } catch (error) {
    draft.failSave(error instanceof Error ? error.message : String(error));
  }
}
