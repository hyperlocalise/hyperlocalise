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

import type { MultilingualDrafts } from "@/components/content-editor/multilingual/store/content-editor-multilingual-drafts-store";
import type { ContentEditorSegmentConcordanceResult } from "@/components/content-editor/shared/dependencies";
import type { ContentEditorFormatCheck } from "@/packages/strings/describing-strings/string-types";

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
 * {@link ContentEditorPanelLocaleController} fetches them.
 */
export class ContentEditorPanelLocaleStore {
  focus: ContentEditorPanelLocaleFocus | null = null;
  readonly entries = observable.map<string, LocaleEntry>();

  constructor(private readonly drafts: MultilingualDrafts) {
    makeAutoObservable<this, "drafts">(this, { drafts: false }, { autoBind: true });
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
    return this.focus ? this.entryFor(this.focus.segmentId, this.focus.locale) : undefined;
  }

  entryFor(segmentId: string, locale: string): LocaleEntry | undefined {
    return this.entries.get(entryKey(segmentId, locale));
  }

  resetForFileScope() {
    this.focus = null;
    this.entries.clear();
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

  startLookup(segmentId: string, locale: string) {
    this.ensureEntry(segmentId, locale).concordanceLoading = true;
  }

  finishLookup(
    segmentId: string,
    locale: string,
    concordance: ContentEditorSegmentConcordanceResult,
  ) {
    const entry = this.ensureEntry(segmentId, locale);
    entry.concordance = concordance;
    entry.concordanceLoading = false;
  }

  startCheck(segmentId: string, locale: string) {
    this.ensureEntry(segmentId, locale).checking = true;
  }

  /** Without `checks` the check failed, and the last result stays. */
  finishCheck(segmentId: string, locale: string, checks?: ContentEditorFormatCheck[]) {
    const entry = this.ensureEntry(segmentId, locale);
    entry.checking = false;
    if (checks) {
      entry.formatChecks = checks;
    }
  }

  setCommentCount(segmentId: string, locale: string, count: number) {
    this.ensureEntry(segmentId, locale).commentCount = count;
  }

  /** Puts `text` in the followed cell's draft, as typing in the cell would, and returns the draft. */
  changeText(text: string) {
    if (!this.focus) {
      return null;
    }
    const draft = this.drafts.get(this.focus.cellKey, this.text);
    draft.change(text);
    return draft;
  }
}
