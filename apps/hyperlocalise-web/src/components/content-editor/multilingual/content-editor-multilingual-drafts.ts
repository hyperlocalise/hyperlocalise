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
import { makeAutoObservable, observable, runInAction } from "mobx";

/** A cell outlives its virtualized row and owns its serial write queue. */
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

  async save(write: (text: string) => Promise<void>) {
    this.requestedText = this.text;
    if (this.saving) return;
    this.saving = true;
    this.error = null;
    this.ignoreSaveError = false;
    try {
      while (this.requestedText !== null) {
        const submitted = this.requestedText;
        this.requestedText = null;
        if (submitted === this.savedText) continue;
        this.submittedText = submitted;
        await write(submitted);
        runInAction(() => {
          this.savedText = submitted;
          this.submittedText = null;
        });
      }
    } catch (error) {
      runInAction(() => {
        this.requestedText = null;
        this.submittedText = null;
        if (this.ignoreSaveError) {
          this.text = this.savedText;
          this.error = null;
          this.ignoreSaveError = false;
          return;
        }
        this.error = error instanceof Error ? error.message : String(error);
      });
    } finally {
      runInAction(() => {
        this.saving = false;
        this.submittedText = null;
      });
    }
  }
}

export const multilingualCellId = (segmentId: string, locale: string) =>
  JSON.stringify([segmentId, locale]);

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
