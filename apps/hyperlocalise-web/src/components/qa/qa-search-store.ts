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
export const DEFAULT_QA_STATUS_FILTER = "open";
import { makeAutoObservable } from "mobx";

/** What someone types in the findings' search field, and the text the findings are searched by. */
export class QaSearchStore {
  draft = "";
  text = "";

  constructor() {
    makeAutoObservable(this, {}, { autoBind: true });
  }

  /** The field holds text that the findings don't follow yet. */
  get isWaiting() {
    return this.draft.trim() !== this.text;
  }

  setDraft(draft: string) {
    this.draft = draft;
    // Emptying the field is a decision, not a pause in typing.
    if (!draft.trim()) this.text = "";
  }

  commit() {
    this.text = this.draft.trim();
  }

  clear() {
    this.draft = "";
    this.text = "";
  }
}
