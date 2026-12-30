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
import { makeAutoObservable, observable } from "mobx";

/** What is known to happen while someone waits: a lookup of matches and terms, then the AI's reply. */
export type AiSuggestionWait = {
  step: "lookingUp" | "writing";
  /** The step before it was a lookup of matches and terms. */
  hasLookedUp: boolean;
  /** When this step began. */
  startedAt: number;
};

export type AiSuggestionFailure = {
  message: string;
  /** Asking again cannot help until there is AI credit again. */
  creditExhausted?: boolean;
};

/**
 * The AI suggestions that were asked for in the open file. Each belongs to its string, so people can
 * type or open another string while one is written. The suggested text itself is kept with what the
 * editor knows about the string.
 */
export class AiSuggestionStore {
  private readonly waits = observable.map<string, AiSuggestionWait>({}, { deep: false });
  private readonly failures = observable.map<string, AiSuggestionFailure>({}, { deep: false });
  /** Strings whose suggestion is on screen, until it is used or closed. */
  private readonly opened = observable.set<string>();

  constructor() {
    makeAutoObservable(this, {}, { autoBind: true });
  }

  waitOf(segmentId: string) {
    return this.waits.get(segmentId);
  }

  isWaiting(segmentId: string) {
    return this.waits.has(segmentId);
  }

  failureOf(segmentId: string) {
    return this.failures.get(segmentId);
  }

  isOpen(segmentId: string) {
    return this.opened.has(segmentId);
  }

  open(segmentId: string) {
    this.opened.add(segmentId);
  }

  close(segmentId: string) {
    this.opened.delete(segmentId);
  }

  start(segmentId: string, step: AiSuggestionWait["step"]) {
    this.failures.delete(segmentId);
    this.waits.set(segmentId, { step, hasLookedUp: false, startedAt: Date.now() });
  }

  /** The lookup is done. */
  startWriting(segmentId: string) {
    this.waits.set(segmentId, {
      step: "writing",
      hasLookedUp: true,
      startedAt: Date.now(),
    });
  }

  fail(segmentId: string, failure: AiSuggestionFailure) {
    this.failures.set(segmentId, failure);
  }

  finish(segmentId: string) {
    this.waits.delete(segmentId);
  }

  /** The open file or language changed. */
  reset() {
    this.waits.clear();
    this.failures.clear();
    this.opened.clear();
  }
}
