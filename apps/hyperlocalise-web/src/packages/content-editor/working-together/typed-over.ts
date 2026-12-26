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

import type { ContentEditorCell } from "./conflicts-store";

/** A string whose source is no longer the one this person translated. */
export type ContentEditorSourceChange = ContentEditorCell & {
  before: string;
  after: string;
  /** Set once a save was refused for it: what to do again when the text still fits. */
  refused?: { approve: boolean };
};

type TypedOver = ContentEditorCell & {
  sourceText: string;
  /** The source a refused save named, for as long as the list still shows the old one. */
  newerSource?: string;
  /** The old source the list still showed when the person said that their text fits the new one. */
  outdatedSource?: string;
  refused?: { approve: boolean };
};

const cellKey = (segmentId: string, targetLocale: string) => `${segmentId}\0${targetLocale}`;

/** The server compares them the same way. */
const isSameSource = (left: string, right: string) => left.trim() === right.trim();

/**
 * The source text that each unsaved translation was typed over. The list takes in a new source as
 * soon as it reads one, so this is what tells a save which source the person had in front of them.
 */
export class ContentEditorTypedOver {
  private readonly cells = observable.map<string, TypedOver>();

  /** `currentSource` is the source the list shows now. */
  constructor(private readonly currentSource: (segmentId: string) => string | undefined) {
    makeAutoObservable<this, "currentSource">(
      this,
      { currentSource: false, sourceText: false, changeOn: false },
      { autoBind: true },
    );
  }

  /** The strings that have unsaved text now. Those that had some already keep their source. */
  follow(unsaved: readonly ContentEditorCell[]) {
    const keys = new Set(unsaved.map((cell) => cellKey(cell.segmentId, cell.targetLocale)));
    for (const key of this.cells.keys()) if (!keys.has(key)) this.cells.delete(key);
    for (const cell of unsaved) {
      const key = cellKey(cell.segmentId, cell.targetLocale);
      const sourceText = this.cells.has(key) ? undefined : this.currentSource(cell.segmentId);
      if (sourceText !== undefined) this.cells.set(key, { ...cell, sourceText });
    }
  }

  /** The source this string's unsaved text was typed over. Undefined when it has none. */
  sourceText(segmentId: string, targetLocale: string) {
    return this.cells.get(cellKey(segmentId, targetLocale))?.sourceText;
  }

  /** The first change under one of the strings an input saves to. */
  changeOn(
    segmentIds: readonly string[],
    targetLocale: string,
  ): ContentEditorSourceChange | undefined {
    for (const segmentId of segmentIds) {
      const cell = this.cells.get(cellKey(segmentId, targetLocale));
      if (!cell) continue;
      const { sourceText: before, newerSource, outdatedSource, refused, sourcePath } = cell;
      const shown = this.currentSource(segmentId);
      const isKnown =
        shown === undefined ||
        isSameSource(shown, before) ||
        (outdatedSource !== undefined && isSameSource(shown, outdatedSource));
      const after = isKnown ? newerSource : shown;
      if (after === undefined || isSameSource(after, before)) continue;
      return { sourcePath, targetLocale, segmentId, before, after, refused };
    }
    return undefined;
  }

  /**
   * A save of the string's unsaved text was refused because the source had changed. `sourceText` is
   * the one the save went by, and `newerSource` the one the server has, when it said so.
   */
  refuse(
    { segmentId, targetLocale, sourcePath }: ContentEditorCell,
    refusal: { sourceText?: string; newerSource?: string; approve: boolean },
  ) {
    const key = cellKey(segmentId, targetLocale);
    const cell = this.cells.get(key);
    const sourceText = refusal.sourceText ?? cell?.sourceText;
    if (sourceText === undefined) return;
    this.cells.set(key, {
      segmentId,
      targetLocale,
      sourcePath,
      sourceText,
      newerSource: refusal.newerSource,
      outdatedSource: cell?.outdatedSource,
      refused: { approve: refusal.approve },
    });
  }

  /** The person says that their text fits the new source, so saves go by that one from now on. */
  accept({ segmentId, targetLocale, after }: ContentEditorSourceChange) {
    const key = cellKey(segmentId, targetLocale);
    const cell = this.cells.get(key);
    if (!cell) return;
    const { refused: _refused, newerSource: _newerSource, ...rest } = cell;
    const outdatedSource = this.currentSource(segmentId);
    this.cells.set(key, { ...rest, sourceText: after, outdatedSource });
  }
}
