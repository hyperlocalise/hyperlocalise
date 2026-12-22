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
import { reaction } from "mobx";

import type { CommandMenuSection, CommandMenuStore } from "./command-menu-store";

const SEARCH_DEBOUNCE_MS = 150;
const RECENT_STORAGE_PREFIX = "hyperlocalise:command-menu-recent:";

export type CommandMenuControllerStore = Pick<
  CommandMenuStore,
  | "beginSearch"
  | "clearSearch"
  | "currentPageId"
  | "failSearch"
  | "finishSearch"
  | "isOpen"
  | "recentIds"
  | "restoreRecent"
  | "retryCount"
  | "searchableSections"
  | "trimmedQuery"
>;

function readRecent(key: string): string[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(key) ?? "[]");
    return Array.isArray(parsed) ? parsed.filter((id) => typeof id === "string") : [];
  } catch {
    return [];
  }
}

function writeRecent(key: string, ids: readonly string[]) {
  try {
    localStorage.setItem(key, JSON.stringify(ids));
  } catch {
    // Storage is full or blocked. Recent commands then last until the page reloads.
  }
}

/** Runs the sections' server searches, and keeps recent commands in this browser. */
export class CommandMenuController {
  private disposers: (() => void)[] = [];
  private timer: ReturnType<typeof setTimeout> | undefined;
  private inFlight = new Map<string, AbortController>();

  constructor(
    private readonly store: CommandMenuControllerStore,
    private readonly storageKey: string,
  ) {}

  start() {
    const key = `${RECENT_STORAGE_PREFIX}${this.storageKey}`;
    this.store.restoreRecent(readRecent(key));
    this.disposers = [
      reaction(
        () => this.store.recentIds,
        (ids) => writeRecent(key, ids),
      ),
      reaction(
        () => ({
          isOpen: this.store.isOpen,
          page: this.store.currentPageId,
          query: this.store.trimmedQuery,
          retryCount: this.store.retryCount,
          sections: this.store.searchableSections,
        }),
        ({ query, sections }) => this.schedule(query, sections),
        {
          equals: (left, right) =>
            left.isOpen === right.isOpen &&
            left.page === right.page &&
            left.query === right.query &&
            left.retryCount === right.retryCount &&
            left.sections.length === right.sections.length &&
            left.sections.every(
              (section, index) =>
                section.id === right.sections[index]?.id &&
                section.search === right.sections[index]?.search,
            ),
        },
      ),
    ];
  }

  dispose() {
    this.disposers.forEach((dispose) => dispose());
    this.disposers = [];
    this.cancel();
  }

  private cancel() {
    clearTimeout(this.timer);
    this.inFlight.forEach((request) => request.abort());
    this.inFlight.clear();
  }

  private schedule(query: string, sections: readonly CommandMenuSection[]) {
    const previous = [...this.inFlight.keys()];
    this.cancel();
    const nextIds = new Set(sections.map((section) => section.id));
    previous.filter((id) => !nextIds.has(id)).forEach((id) => this.store.clearSearch(id));
    if (sections.length === 0) {
      return;
    }
    for (const section of sections) {
      this.inFlight.set(section.id, new AbortController());
      this.store.beginSearch(section.id);
    }
    this.timer = setTimeout(() => {
      for (const section of sections) {
        void this.search(query, section);
      }
    }, SEARCH_DEBOUNCE_MS);
  }

  private async search(query: string, section: CommandMenuSection) {
    const request = this.inFlight.get(section.id);
    if (!request || !section.search) {
      return;
    }
    try {
      const commands = await section.search(query, { signal: request.signal });
      if (!request.signal.aborted) {
        this.store.finishSearch(section.id, commands);
      }
    } catch {
      if (!request.signal.aborted) {
        this.store.failSearch(section.id);
      }
    }
  }
}
