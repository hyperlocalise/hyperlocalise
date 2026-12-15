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

import type { MultilingualDrafts } from "@/components/content-editor/multilingual/content-editor-multilingual-drafts";
import type {
  ContentEditorSegmentConcordanceResult,
  ContentEditorWorkspaceServices,
} from "@/components/content-editor/shared/dependencies";
import type {
  ContentEditorFormatCheck,
  ContentEditorSegment,
} from "@/components/content-editor/shared/types";

/** The Multilingual cell the tool panels follow: its string, its column's language and its text. */
export type ContentEditorPanelLocaleFocus = {
  segmentId: string;
  locale: string;
  /** The cell's key in the Multilingual drafts, which hold its text while it is edited. */
  cellKey: string;
  /** The saved translation when the cell opened. */
  text: string;
};

type LocaleEntry = {
  concordance?: ContentEditorSegmentConcordanceResult;
  concordanceLoading: boolean;
  formatChecks?: ContentEditorFormatCheck[];
  checking: boolean;
  /** How many comments the language has, once the Comments panel has loaded them. */
  commentCount?: number;
};

function entryKey(segmentId: string, locale: string) {
  return JSON.stringify([segmentId, locale]);
}

/**
 * Lets the tool panels follow a Multilingual cell in a language other than the file's.
 * TM, glossary and QA results are kept per string and language, apart from the file's own.
 */
export class ContentEditorPanelLocaleStore {
  focus: ContentEditorPanelLocaleFocus | null = null;
  readonly entries = observable.map<string, LocaleEntry>();
  private generation = 0;

  constructor(private readonly drafts: MultilingualDrafts) {
    makeAutoObservable<this, "drafts" | "generation">(
      this,
      { drafts: false, generation: false },
      { autoBind: true },
    );
  }

  /** The cell's text as it stands, including an unsaved edit. */
  get text() {
    if (!this.focus) {
      return "";
    }
    return this.drafts.cells.get(this.focus.cellKey)?.text ?? this.focus.text;
  }

  /** The text last saved for the cell, which the QA checks run on. */
  get savedText() {
    if (!this.focus) {
      return "";
    }
    return this.drafts.cells.get(this.focus.cellKey)?.savedText ?? this.focus.text;
  }

  get entry(): LocaleEntry | undefined {
    return this.focus
      ? this.entries.get(entryKey(this.focus.segmentId, this.focus.locale))
      : undefined;
  }

  resetForFileScope() {
    this.focus = null;
    this.entries.clear();
    this.generation += 1;
  }

  setFocus(focus: ContentEditorPanelLocaleFocus | null) {
    const current = this.focus;
    if (current && focus && current.cellKey === focus.cellKey && current.text === focus.text) {
      return;
    }
    this.focus = focus;
  }

  private ensureEntry(segmentId: string, locale: string) {
    const key = entryKey(segmentId, locale);
    let entry = this.entries.get(key);
    if (!entry) {
      // The map stores an observable copy: hand back that copy, not the plain object.
      this.entries.set(key, { concordanceLoading: false, checking: false });
      entry = this.entries.get(key)!;
    }
    return entry;
  }

  /** Loads the string's TM and glossary for the cell's language, then checks its text. */
  async load(
    segment: ContentEditorSegment,
    services: ContentEditorWorkspaceServices | undefined,
    { force = false }: { force?: boolean } = {},
  ) {
    const entry = this.ensureEntry(segment.id, segment.targetLocale);
    const lookup = services?.lookupSegmentConcordance;
    if (lookup && (force || (!entry.concordance && !entry.concordanceLoading))) {
      entry.concordanceLoading = true;
      try {
        const concordance = await lookup(segment);
        runInAction(() => {
          entry.concordance = concordance;
        });
      } catch {
        runInAction(() => {
          entry.concordance = { glossaryTerms: [], translationMemoryMatches: [] };
        });
      } finally {
        runInAction(() => {
          entry.concordanceLoading = false;
        });
      }
    }
    await this.check(segment, services);
  }

  /** Runs the format checks on the cell's saved text for its language. */
  async check(segment: ContentEditorSegment, services: ContentEditorWorkspaceServices | undefined) {
    const validate = services?.validateFormat;
    if (!validate) {
      return;
    }
    const entry = this.ensureEntry(segment.id, segment.targetLocale);
    const generation = ++this.generation;
    entry.checking = true;
    try {
      const checks = await validate(segment, segment.targetText, entry.concordance?.glossaryTerms);
      if (generation === this.generation) {
        runInAction(() => {
          entry.formatChecks = checks;
        });
      }
    } catch {
      // A failed check leaves the last result; the cell's own save reports errors.
    } finally {
      if (generation === this.generation) {
        runInAction(() => {
          entry.checking = false;
        });
      }
    }
  }

  setCommentCount(segmentId: string, locale: string, count: number) {
    this.ensureEntry(segmentId, locale).commentCount = count;
  }

  /** Puts `text` in the cell and saves it, as typing in the cell would. */
  writeText(text: string, save: (text: string) => Promise<void>) {
    if (!this.focus) {
      return;
    }
    const draft = this.drafts.get(this.focus.cellKey, this.text);
    draft.change(text);
    return draft.save(save);
  }
}
