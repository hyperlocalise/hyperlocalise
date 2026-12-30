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

import { suggestedChoice, type Choice, type DifferingText } from "../differing-texts";

/** Something that Undo takes back: the choice for a text, or all drafts archived at once. */
export type Step =
  | { kind: "text"; id: string }
  | { kind: "drafts"; archived: number; archivedAt: string | null };

/**
 * One pass through the texts of a memory with different translations: which one is asked about, what
 * was chosen, and what Undo takes back. The texts come from the server, so methods take them.
 */
export class ChoosingStore {
  /** False on the first screen, which offers to archive the drafts. */
  started = false;
  /** While all drafts are archived or brought back. */
  isMovingDrafts = false;
  steps: Step[] = [];
  /** A keyboard shows the next text at once. Only a pointer fades it in. */
  byPointer = false;
  private readonly choices = observable.map<string, Choice>();
  /** An undo changes the revision of a text, so its newer copy replaces the loaded one. */
  private readonly newer = observable.map<string, DifferingText>(undefined, { deep: false });
  /** The text people opened. Without one, the first open text is asked about. */
  private openedId: string | null = null;
  private marked: Choice | null = null;

  constructor() {
    makeAutoObservable(this, {}, { autoBind: true });
  }

  get decidedCount() {
    return this.choices.size;
  }

  get archivedDrafts() {
    return this.steps.reduce((sum, step) => sum + (step.kind === "drafts" ? step.archived : 0), 0);
  }

  choiceFor(id: string) {
    return this.choices.get(id);
  }

  latest(text: DifferingText) {
    return this.newer.get(text.id) ?? text;
  }

  current(texts: readonly DifferingText[]): DifferingText | null {
    const text = texts.find(({ id }) => id === this.openedId) ?? this.nextOpen(texts, null);
    return text ? this.latest(text) : null;
  }

  /** The translation that Keep keeps: the marked one, the one kept before, or our suggestion. */
  markedFor(text: DifferingText): Choice | null {
    if (this.marked) return this.marked;
    return this.choices.has(text.id) ? this.choices.get(text.id)! : suggestedChoice(text);
  }

  /** Whether another open text is left to go to. */
  canSkip(texts: readonly DifferingText[]) {
    const current = this.current(texts);
    return Boolean(current && this.nextOpen(texts, current.id));
  }

  start() {
    this.started = true;
  }

  open(id: string, byPointer: boolean) {
    this.openedId = id;
    this.marked = null;
    this.byPointer = byPointer;
  }

  mark(choice: Choice) {
    this.marked = choice;
  }

  moveMark(text: DifferingText, step: 1 | -1) {
    const ids = text.translations.map(({ entry }) => entry.id);
    const at = ids.indexOf(this.markedFor(text) ?? "");
    const next = at < 0 ? (step > 0 ? 0 : ids.length - 1) : (at + step + ids.length) % ids.length;
    this.marked = ids[next]!;
  }

  skip(texts: readonly DifferingText[], byPointer: boolean) {
    const next = this.nextOpen(texts, this.current(texts)?.id ?? null);
    if (next) this.open(next.id, byPointer);
  }

  /** Remembers the choice and goes to the next open text. */
  decide(texts: readonly DifferingText[], id: string, choice: Choice, byPointer: boolean) {
    this.choices.set(id, choice);
    this.steps = this.steps.filter((step) => step.kind !== "text" || step.id !== id);
    this.steps.push({ kind: "text", id });
    this.openedId = this.nextOpen(texts, id)?.id ?? null;
    this.marked = null;
    this.byPointer = byPointer;
  }

  /** Asks about a text again, after its choice was taken back or not saved. */
  reopen(id: string, byPointer = false) {
    this.choices.delete(id);
    this.steps = this.steps.filter((step) => step.kind !== "text" || step.id !== id);
    this.open(id, byPointer);
  }

  /** Puts a choice back whose undo was not saved. */
  restore(id: string, choice: Choice) {
    this.choices.set(id, choice);
    this.steps.push({ kind: "text", id });
  }

  replaceText(text: DifferingText) {
    this.newer.set(text.id, text);
  }

  beginMovingDrafts() {
    this.isMovingDrafts = true;
  }

  endMovingDrafts() {
    this.isMovingDrafts = false;
  }

  /** The drafts are archived and the texts loaded again without them. */
  finishDrafts(step: { archived: number; archivedAt: string | null }) {
    this.reset();
    this.steps = [{ kind: "drafts", ...step }];
    this.started = true;
  }

  reset() {
    this.started = false;
    this.steps = [];
    this.choices.clear();
    this.newer.clear();
    this.openedId = null;
    this.marked = null;
    this.byPointer = false;
  }

  /** The first text without a choice after another one, and then from the start. */
  private nextOpen(texts: readonly DifferingText[], afterId: string | null) {
    const at = texts.findIndex(({ id }) => id === afterId);
    const order = [...texts.slice(at + 1), ...texts.slice(0, Math.max(at, 0))];
    return order.find(({ id }) => !this.choices.has(id)) ?? null;
  }
}
