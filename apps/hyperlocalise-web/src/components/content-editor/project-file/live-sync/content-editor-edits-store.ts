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

import { ContentEditorConflictsStore } from "@/packages/content-editor/working-together/conflicts-store";

const cellKey = (segmentId: string, locale: string) => JSON.stringify([segmentId, locale]);

/** The person's edits on their way to the server, in every file. Live sync writes it. */
export class ContentEditorEditsStore {
  private state: EditsState = { pending: [], rejected: [], connection: "connecting" };

  /** What others did to the strings the person is working on. */
  readonly conflicts = new ContentEditorConflictsStore();

  constructor(
    private readonly forget: (mutationIds: readonly string[]) => Promise<void>,
    private readonly dropText?: (edit: RejectedEdit) => void,
  ) {
    makeAutoObservable<this, "state" | "forget" | "dropText">(this, {
      state: observableRef,
      forget: false,
      dropText: false,
      conflicts: false,
      // Takes an array, and only reads.
      isKeptHere: false,
    });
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

  /** The strings with an edit that waits for the connection, by language. Empty while it works. */
  private get keptHere(): ReadonlySet<string> {
    const cells = new Set<string>();
    if (!this.isOffline) return cells;
    for (const { mutation, scope } of this.state.pending) {
      const value = mutation.intent.value;
      if (!value || !("keyId" in value)) continue;
      // Not every edit names its language. Those are about the file that they were made in.
      const locale = "locale" in value && value.locale ? value.locale : scope.locale;
      cells.add(cellKey(value.keyId, locale));
    }
    return cells;
  }

  /** Whether an edit to one of the strings waits in this browser, because nothing gets through. */
  isKeptHere(segmentIds: readonly string[], targetLocale: string) {
    return segmentIds.some((id) => this.keptHere.has(cellKey(id, targetLocale)));
  }

  /** Edits the server refused, with text the person has not dealt with yet. */
  get refused(): readonly RejectedEdit[] {
    return this.state.rejected;
  }

  /** Gives up a refused edit, and its text in the input: the person can be unable to edit that. */
  discard(edit: RejectedEdit) {
    this.dropText?.(edit);
    this.dismiss([edit.mutation.mutationId]);
  }

  dismiss(mutationIds: readonly string[]) {
    void this.forget(mutationIds).catch(() => undefined);
  }
}
