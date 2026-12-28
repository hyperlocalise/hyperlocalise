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

/** What a translator does with their first strings, in the order the bar suggests. */
export const FIRST_STRINGS_STEPS = ["memory-match", "qa-check", "draft", "query"] as const;

export type FirstStringsStep = (typeof FIRST_STRINGS_STEPS)[number];

/** Where it is remembered what someone has seen and done, such as the editor's `guidance`. */
export type FirstStringsMemory = {
  hasSeen(mark: string): boolean;
  markSeen(mark: string): void;
};

/** Set once the bar has shown, so it comes back on the next visit until it is finished. */
const STARTED_MARK = "first:started";
const HIDDEN_MARK = "first:hidden";

export function firstStringsMark(step: FirstStringsStep) {
  return `first:${step}`;
}

/**
 * How far a translator is with their first strings. The editor reports each step when it has
 * really happened; reports count only while the bar is open, so nothing is remembered for
 * people who never see it.
 */
export class FirstStringsStore {
  private started = false;
  /** The steps the open file allows; a project without queries has no "Ask a query". */
  steps: readonly FirstStringsStep[] = [];

  constructor(private readonly memory: FirstStringsMemory) {
    makeAutoObservable<this, "memory">(
      this,
      { memory: false, steps: observableRef, isDone: false },
      { autoBind: true },
    );
  }

  /**
   * Opens the bar for someone new. It stays closed for people who hid it, finished it, or
   * worked in the editor before the bar existed (`isNew` is false).
   */
  start(steps: readonly FirstStringsStep[], { isNew }: { isNew: boolean }) {
    this.steps = steps;
    if (this.started || steps.length === 0 || this.memory.hasSeen(HIDDEN_MARK)) {
      return;
    }
    if (!isNew && !this.memory.hasSeen(STARTED_MARK)) {
      return;
    }
    if (steps.every((step) => this.isDone(step))) {
      return;
    }
    this.memory.markSeen(STARTED_MARK);
    this.started = true;
  }

  /** Stays true after the last step, so people see it tick. */
  get isOpen() {
    return this.started && this.steps.length > 0 && !this.memory.hasSeen(HIDDEN_MARK);
  }

  isDone(step: FirstStringsStep) {
    return this.memory.hasSeen(firstStringsMark(step));
  }

  get doneSteps(): readonly FirstStringsStep[] {
    return this.steps.filter((step) => this.isDone(step));
  }

  complete(step: FirstStringsStep) {
    if (this.isOpen) {
      this.memory.markSeen(firstStringsMark(step));
    }
  }

  hide() {
    this.memory.markSeen(HIDDEN_MARK);
  }
}
