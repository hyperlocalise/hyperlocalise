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

export type ContentEditorBulkAction =
  | "approve"
  | "approve_source"
  | "skip"
  | "hide"
  | "unhide"
  | "lock"
  | "unlock";

/** Progress of the bulk action (approve, skip, hide, lock) running on checked rows. */
export class ContentEditorBulkActionStore {
  isPending = false;
  action: ContentEditorBulkAction | null = null;
  completedCount = 0;
  totalCount = 0;
  /** The rows are saved one by one, so the run can end part way. */
  canStop = false;
  isStopping = false;

  constructor() {
    makeAutoObservable(this, {}, { autoBind: true });
  }

  /** Pass a total only when each row reports back; one request for all rows has no count. */
  begin(
    action: ContentEditorBulkAction,
    totalCount = 0,
    { canStop = false }: { canStop?: boolean } = {},
  ) {
    this.action = action;
    this.isPending = true;
    this.completedCount = 0;
    this.totalCount = totalCount;
    this.canStop = canStop;
    this.isStopping = false;
  }

  /** For rows sent in several requests: how many are saved so far. */
  setProgress(completedCount: number, totalCount: number) {
    this.completedCount = completedCount;
    this.totalCount = totalCount;
  }

  /** Lets the rows being saved finish, and starts no more. */
  stop() {
    if (this.isPending && this.canStop) this.isStopping = true;
  }

  recordCompleted() {
    this.completedCount += 1;
  }

  end() {
    this.isPending = false;
    this.isStopping = false;
  }

  resetForFileScope() {
    this.isPending = false;
    this.isStopping = false;
    this.completedCount = 0;
    this.totalCount = 0;
  }
}
