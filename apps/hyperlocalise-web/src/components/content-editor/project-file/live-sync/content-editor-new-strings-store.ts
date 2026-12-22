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

/** Whether the open list leaves out strings its files gained. Live sync writes it. */
export class ContentEditorNewStringsStore {
  isWaiting = false;

  constructor() {
    makeAutoObservable(this);
  }

  setWaiting(isWaiting: boolean) {
    this.isWaiting = isWaiting;
  }
}
