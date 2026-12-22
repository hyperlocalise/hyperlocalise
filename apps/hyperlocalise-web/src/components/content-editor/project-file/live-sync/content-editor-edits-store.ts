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
import { makeAutoObservable, observableRef } from "mobx";

import type { EditsState } from "@/lib/harmonia/harmonia-client";
import type { RejectedEdit } from "@/lib/harmonia/replica";

/** The person's edits on their way to the server, in every file. Live sync writes it. */
export class ContentEditorEditsStore {
  private state: EditsState = { pending: [], rejected: [], connection: "connecting" };

  constructor(private readonly forget: (mutationIds: readonly string[]) => Promise<void>) {
    makeAutoObservable<this, "state" | "forget">(this, { state: observableRef, forget: false });
  }

  update(state: EditsState) {
    this.state = state;
  }

  /** Edits the browser keeps until the server has them. */
  get unsyncedCount() {
    return this.state.pending.length;
  }

  get isOffline() {
    return this.state.connection === "offline";
  }

  /** Edits the server refused, with text the person has not dealt with yet. */
  get refused(): readonly RejectedEdit[] {
    return this.state.rejected;
  }

  dismiss(mutationIds: readonly string[]) {
    void this.forget(mutationIds).catch(() => undefined);
  }
}
