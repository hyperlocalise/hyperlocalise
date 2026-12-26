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

import type {
  MemoryAlignResponse,
  MemoryAlignRow,
  MemoryAlignSegmentation,
} from "@/lib/memory/align-files";

export type AlignedPair = MemoryAlignRow & { id: number; selected: boolean };
export type AlignedPairsFilter = "all" | "check";

/** Rows shown at first, and added each time. Every row has two text fields. */
export const ALIGNED_PAIRS_PAGE_SIZE = 100;

const isComplete = (pair: Pick<AlignedPair, "source" | "target">) =>
  pair.source.trim() !== "" && pair.target.trim() !== "";

const join = (first: string, second: string) =>
  first && second ? `${first}\n${second}` : first || second;

/** The files to align, then the pairs go-svc found, which a person corrects before the import. */
export class AlignFilesStore {
  sourceFile: File | null = null;
  targetFile: File | null = null;
  sourceLocale: string;
  targetLocale: string;
  segmentation: MemoryAlignSegmentation = "paragraph";
  /** Null until the files are aligned. */
  pairs: readonly AlignedPair[] | null = null;
  filter: AlignedPairsFilter = "all";
  visibleCount = ALIGNED_PAIRS_PAGE_SIZE;

  constructor(locales: { sourceLocale: string; targetLocale: string }) {
    this.sourceLocale = locales.sourceLocale;
    this.targetLocale = locales.targetLocale;
    makeAutoObservable(
      this,
      { sourceFile: observableRef, targetFile: observableRef, pairs: observableRef },
      { autoBind: true },
    );
  }

  get canAlign() {
    return (
      this.sourceFile !== null &&
      this.targetFile !== null &&
      this.sourceLocale !== "" &&
      this.targetLocale !== "" &&
      this.sourceLocale.toLowerCase() !== this.targetLocale.toLowerCase()
    );
  }

  get sameLocale() {
    return this.sourceLocale.toLowerCase() === this.targetLocale.toLowerCase();
  }

  get selectedPairs() {
    return (this.pairs ?? []).filter((pair) => pair.selected && isComplete(pair));
  }

  get checkCount() {
    return (this.pairs ?? []).filter((pair) => pair.check).length;
  }

  get filteredPairs() {
    const pairs = this.pairs ?? [];
    return this.filter === "check" ? pairs.filter((pair) => pair.check) : pairs;
  }

  get visiblePairs() {
    return this.filteredPairs.slice(0, this.visibleCount);
  }

  setFile(side: "source" | "target", file: File | null) {
    if (side === "source") this.sourceFile = file;
    else this.targetFile = file;
  }

  setLocale(side: "source" | "target", locale: string) {
    if (side === "source") this.sourceLocale = locale;
    else this.targetLocale = locale;
  }

  setSegmentation(segmentation: MemoryAlignSegmentation) {
    this.segmentation = segmentation;
  }

  /** Doubtful pairs start unselected, so nobody imports them without a look. */
  showPairs(response: Pick<MemoryAlignResponse, "sourceLocale" | "targetLocale" | "rows">) {
    this.sourceLocale = response.sourceLocale;
    this.targetLocale = response.targetLocale;
    this.pairs = response.rows.map((row, id) => ({
      ...row,
      id,
      selected: !row.check && isComplete(row),
    }));
    this.filter = "all";
    this.visibleCount = ALIGNED_PAIRS_PAGE_SIZE;
  }

  /** Back to the files, which stay chosen. */
  discardPairs() {
    this.pairs = null;
  }

  setFilter(filter: AlignedPairsFilter) {
    this.filter = filter;
    this.visibleCount = ALIGNED_PAIRS_PAGE_SIZE;
  }

  showMore() {
    this.visibleCount += ALIGNED_PAIRS_PAGE_SIZE;
  }

  setSelected(id: number, selected: boolean) {
    this.replace(id, (pair) => ({ ...pair, selected: selected && isComplete(pair) }));
  }

  /** Selects or clears every pair that the filter shows. */
  setAllSelected(selected: boolean) {
    const shown = new Set(this.filteredPairs.map((pair) => pair.id));
    this.pairs = (this.pairs ?? []).map((pair) =>
      shown.has(pair.id) ? { ...pair, selected: selected && isComplete(pair) } : pair,
    );
  }

  /** A pair that someone corrected is meant to be imported. */
  editText(id: number, side: "source" | "target", text: string) {
    this.replace(id, (pair) => {
      const next = { ...pair, [side]: text };
      return { ...next, selected: isComplete(next) };
    });
  }

  canMergeWithNext(id: number) {
    const last = this.pairs?.at(-1);
    return last !== undefined && last.id !== id;
  }

  /** Joins a pair with the one below it, for a text that the files split differently. */
  mergeWithNext(id: number) {
    const pairs = this.pairs ?? [];
    const index = pairs.findIndex((pair) => pair.id === id);
    const pair = pairs[index];
    const next = pairs[index + 1];
    if (!pair || !next) return;
    const merged = {
      ...pair,
      source: join(pair.source, next.source),
      target: join(pair.target, next.target),
    };
    this.pairs = [
      ...pairs.slice(0, index),
      { ...merged, selected: isComplete(merged) },
      ...pairs.slice(index + 2),
    ];
  }

  private replace(id: number, change: (pair: AlignedPair) => AlignedPair) {
    this.pairs = (this.pairs ?? []).map((pair) => (pair.id === id ? change(pair) : pair));
  }
}
