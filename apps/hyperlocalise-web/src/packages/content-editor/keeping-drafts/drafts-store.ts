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

/** A cell outlives its virtualized row. {@link saveMultilingualDraft} writes its text, one save at a time. */
export class MultilingualDraft {
  text: string;
  savedText: string;
  saving = false;
  error: string | null = null;
  private requestedText: string | null = null;
  private submittedText: string | null = null;
  private ignoreSaveError = false;

  constructor(text: string) {
    this.text = text;
    this.savedText = text;
    makeAutoObservable(this, {}, { autoBind: true });
  }

  get dirty() {
    return this.text !== this.savedText || this.saving;
  }
  change(text: string) {
    this.text = text;
    this.error = null;
    // Typing after a cancel is a new edit, so a failed save must not take it away.
    this.ignoreSaveError = false;
  }

  /** Treats `text` as the saved baseline, including writes that did not go through `save`. */
  accept(text: string) {
    this.text = text;
    this.savedText = text;
    this.error = null;
    this.requestedText = null;
  }
  cancel() {
    this.requestedText = null;
    this.error = null;
    if (this.saving && this.submittedText !== null) {
      this.text = this.submittedText;
      this.ignoreSaveError = true;
      return;
    }
    this.text = this.savedText;
  }

  /** Asks for the text to be saved. False when a save under way will take it along. */
  requestSave() {
    this.requestedText = this.text;
    if (this.saving) return false;
    this.saving = true;
    this.error = null;
    this.ignoreSaveError = false;
    return true;
  }

  /** The text to write next, or null when everything asked for is saved. */
  startNextWrite() {
    const text = this.requestedText;
    this.requestedText = null;
    if (text === null || text === this.savedText) return null;
    this.submittedText = text;
    return text;
  }

  finishWrite(text: string) {
    this.savedText = text;
    this.submittedText = null;
  }

  finishSave() {
    this.saving = false;
  }

  failSave(message: string) {
    this.saving = false;
    this.requestedText = null;
    this.submittedText = null;
    if (this.ignoreSaveError) {
      this.ignoreSaveError = false;
      this.text = this.savedText;
      return;
    }
    this.error = message;
  }
}

export const multilingualCellId = (segmentId: string, locale: string) =>
  JSON.stringify([segmentId, locale]);

/** The string and language that a {@link multilingualCellId} stands for. */
export function parseMultilingualCellId(cellId: string) {
  const [segmentId, locale] = JSON.parse(cellId) as [string, string];
  return { segmentId, locale };
}

export class MultilingualDrafts {
  readonly cells = observable.map<string, MultilingualDraft>();
  constructor() {
    makeAutoObservable(this, {}, { autoBind: true });
  }
  get dirty() {
    return [...this.cells.values()].some((cell) => cell.dirty);
  }
  /** The strings and languages with unsaved text, as {@link multilingualCellId}. */
  get dirtyCellIds(): ReadonlySet<string> {
    return new Set(
      [...this.cells].flatMap(([key, cell]) => {
        const [, , id, locale] = JSON.parse(key) as string[];
        return cell.dirty ? [multilingualCellId(id!, locale!)] : [];
      }),
    );
  }
  get(key: string, text: string) {
    let cell = this.cells.get(key);
    if (!cell) {
      cell = new MultilingualDraft(text);
      this.cells.set(key, cell);
    } else if (!cell.dirty && !cell.error) {
      cell.text = text;
      cell.savedText = text;
    }
    return cell;
  }
  /** Puts text back that could not be saved, unless the cell holds newer text. */
  restore(key: string, savedText: string, text: string) {
    if (this.cells.get(key)?.dirty) return false;
    const cell = new MultilingualDraft(savedText);
    cell.text = text;
    this.cells.set(key, cell);
    return true;
  }
  /** `activeIds` is the open cell's string, or every form of a plural row's string. */
  releaseInactive(
    activeIds: string | readonly string[] | undefined,
    activeLocale: string | undefined,
  ) {
    const active = new Set(typeof activeIds === "string" ? [activeIds] : (activeIds ?? []));
    for (const [key, cell] of this.cells) {
      const [, , id, locale] = JSON.parse(key) as string[];
      if ((!active.has(id!) || locale !== activeLocale) && !cell.dirty && !cell.error)
        this.cells.delete(key);
    }
  }
  release(key: string) {
    const cell = this.cells.get(key);
    if (cell && !cell.dirty && !cell.error) this.cells.delete(key);
  }
  clear() {
    this.cells.clear();
  }
  /** Dirty or failed cells survive; the unsaved-changes guard decides whether to discard them. */
  resetForFileScope() {
    this.releaseInactive(undefined, undefined);
  }
}
