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
import { makeAutoObservable, observable, observableRef } from "mobx";
import type { ComponentType } from "react";

import { scoreCommand } from "./command-menu-search";

export type CommandMenuIcon = ComponentType<{ className?: string }>;

/** A second list of commands, opened by a command. Sections join it with `page: page.id`. */
export type CommandMenuPage = {
  id: string;
  title: string;
  placeholder?: string;
};

type CommandMenuCommandBase = {
  /** Unique across the menu and the same on every visit, because recent commands are kept by ID. */
  id: string;
  label: string;
  /** Muted text after the label, such as a project's owner. Not searched. */
  detail?: string;
  icon?: CommandMenuIcon;
  /** Other words people may type for this command. */
  keywords?: readonly string[];
  /** Keys shown at the end of the row, like `"mod+s"`. The feature binds them itself. */
  shortcut?: string;
  disabled?: boolean;
  /** Marks the current choice, such as the active theme. */
  checked?: boolean;
  /** Keeps the command out of the list until someone types, for long lists such as projects. */
  searchOnly?: boolean;
};

export type CommandMenuCommand = CommandMenuCommandBase &
  (
    | {
        /** Runs after the menu has closed. */
        run: () => void;
        keepOpen?: false;
      }
    | {
        /** The menu stays open, and the row shows a spinner until a returned Promise settles. */
        run: () => void | Promise<void>;
        keepOpen: true;
      }
    | { href: string }
    | { opens: CommandMenuPage }
  );

export type CommandMenuSearch = (
  query: string,
  options: { signal: AbortSignal },
) => Promise<readonly CommandMenuCommand[]>;

/** One labelled group of commands. Features register sections to extend the menu. */
export type CommandMenuSection = {
  id: string;
  label: string;
  /** Higher comes first. Use `COMMAND_MENU_PRIORITY`. */
  priority?: number;
  /** The page this section shows on. Left out, it shows on the first page. */
  page?: string;
  commands?: readonly CommandMenuCommand[];
  /**
   * Finds more commands on a server. Results keep the order they come in. Links that people open
   * from here stay in Recent until the page reloads.
   */
  search?: CommandMenuSearch;
  /** Characters needed before `search` runs. 2 on the first page and 0 on other pages. */
  minSearchLength?: number;
  /** For a section that loads its own `commands`: whether that is still running, or failed. */
  status?: "loading" | "error";
  /** Loads `commands` again. Runs when someone chooses to try again after an error. */
  onRetry?: () => void;
};

export const COMMAND_MENU_PRIORITY = {
  /** What people can do on the page they are on. */
  page: 100,
  default: 0,
  /** Settings and other commands people rarely need. */
  low: -100,
} as const;

export const COMMAND_MENU_RECENT_SECTION_ID = "recent";

const MAX_RECENT_SHOWN = 5;
const MAX_RECENT_KEPT = 20;
const MAX_ROWS_PER_SECTION = 50;
const FIRST_PAGE_MIN_SEARCH_LENGTH = 2;
/** Small enough to only decide between commands that match about equally well. */
const RECENT_SCORE_BONUS = 0.04;

/** Results from a search arrive late, so they go below rows that already match about as well. */
const FOUND_WEIGHT = 0.85;

export type CommandMenuVisibleCommand = {
  command: CommandMenuCommand;
  /** The page or section it belongs to, when it is shown outside of it. */
  origin?: string;
};

export type CommandMenuVisibleSection = {
  id: string;
  /** Null for recent commands, which the view labels. */
  label: string | null;
  commands: readonly CommandMenuVisibleCommand[];
};

type SearchState = {
  status: "loading" | "done" | "error";
  commands: readonly CommandMenuCommand[];
};

type RankedSection = CommandMenuVisibleSection & { score: number; priority: number };

/** The menu's state and the commands registered with it. Async work is in the search controller. */
export class CommandMenuStore {
  isOpen = false;
  query = "";
  /** Open page IDs, from the first opened to the current one. */
  pageStack: string[] = [];
  highlightedId: string | null = null;
  recentIds: readonly string[] = [];
  /** Goes up when someone tries again, which makes the controller search once more. */
  retryCount = 0;

  private readonly sections = observable.map<string, CommandMenuSection>({}, { deep: false });
  private readonly searches = observable.map<string, SearchState>({}, { deep: false });
  /** Opened search results by command ID, because the results themselves go when the menu closes. */
  private readonly openedResults = observable.map<
    string,
    { sectionId: string; command: CommandMenuCommand }
  >({}, { deep: false });
  /** First registration decides the order, so a section that re-registers stays in place. */
  private readonly sectionOrder = new Map<string, number>();
  private afterClose: (() => void) | null = null;

  constructor() {
    makeAutoObservable<
      this,
      | "sections"
      | "searches"
      | "openedResults"
      | "sectionOrder"
      | "afterClose"
      | "hasSearchStatus"
      | "hasSectionStatus"
    >(
      this,
      {
        pageStack: observableRef,
        recentIds: observableRef,
        sections: false,
        searches: false,
        openedResults: false,
        sectionOrder: false,
        afterClose: false,
        // Plain reads, so a computed value that calls them tracks what they read.
        hasSearchStatus: false,
        hasSectionStatus: false,
      },
      { autoBind: true },
    );
  }

  /** Adds a section, or replaces the one with the same ID. Returns a function that removes it. */
  registerSection(section: CommandMenuSection): () => void {
    if (!this.sectionOrder.has(section.id)) {
      this.sectionOrder.set(section.id, this.sectionOrder.size);
    }
    this.sections.set(section.id, section);
    return () => this.unregisterSection(section);
  }

  private unregisterSection(section: CommandMenuSection) {
    // A newer registration under the same ID owns the slot now.
    if (this.sections.get(section.id) !== section) {
      return;
    }
    this.sections.delete(section.id);
    this.searches.delete(section.id);
  }

  /** Opens the menu fresh, on its first page or straight on `page`. */
  open({ page, query = "" }: { page?: string; query?: string } = {}) {
    this.isOpen = true;
    this.query = query;
    this.pageStack = page ? [page] : [];
    this.highlightedId = null;
    this.searches.clear();
    this.afterClose = null;
  }

  close() {
    this.isOpen = false;
  }

  toggle() {
    if (this.isOpen) {
      this.close();
    } else {
      this.open();
    }
  }

  /** Closes the menu and holds `action` until focus is back on the page. */
  closeThen(action: () => void) {
    this.afterClose = action;
    this.close();
  }

  /** The view calls this once the dialog is gone. */
  finishClose() {
    const action = this.afterClose;
    this.afterClose = null;
    action?.();
  }

  setQuery(query: string) {
    this.query = query;
  }

  setPageStack(pages: string[]) {
    this.pageStack = pages;
    this.searches.clear();
  }

  setHighlighted(id: string | null) {
    this.highlightedId = id;
  }

  restoreRecent(ids: readonly string[]) {
    this.recentIds = ids.slice(0, MAX_RECENT_KEPT);
  }

  rememberCommand(id: string) {
    this.recentIds = [id, ...this.recentIds.filter((recent) => recent !== id)].slice(
      0,
      MAX_RECENT_KEPT,
    );
    for (const [sectionId, search] of this.searches) {
      const command = search.commands.find((found) => found.id === id);
      // Only links: an action could hold on to data that is out of date by the next visit.
      if (command && "href" in command) {
        this.openedResults.set(id, { sectionId, command });
      }
    }
    this.openedResults.forEach((_, openedId) => {
      if (!this.recentIds.includes(openedId)) {
        this.openedResults.delete(openedId);
      }
    });
  }

  beginSearch(sectionId: string) {
    // The last results stay up until new ones arrive, so the list does not flash empty.
    this.searches.set(sectionId, {
      status: "loading",
      commands: this.searches.get(sectionId)?.commands ?? [],
    });
  }

  finishSearch(sectionId: string, commands: readonly CommandMenuCommand[]) {
    this.searches.set(sectionId, { status: "done", commands });
  }

  failSearch(sectionId: string) {
    this.searches.set(sectionId, { status: "error", commands: [] });
  }

  clearSearch(sectionId: string) {
    this.searches.delete(sectionId);
  }

  /** Loads everything that failed on this page again. */
  retry() {
    for (const section of this.sectionsOnPage) {
      if (section.status === "error") {
        section.onRetry?.();
      }
    }
    if (this.hasSearchStatus("error")) {
      this.retryCount += 1;
    }
  }

  get trimmedQuery() {
    return this.query.trim();
  }

  private get orderedSections(): readonly CommandMenuSection[] {
    return [...this.sections.values()].sort(
      (left, right) =>
        (right.priority ?? 0) - (left.priority ?? 0) ||
        (this.sectionOrder.get(left.id) ?? 0) - (this.sectionOrder.get(right.id) ?? 0),
    );
  }

  /** Pages that a registered command opens. */
  private get pagesById(): ReadonlyMap<string, CommandMenuPage> {
    const pages = new Map<string, CommandMenuPage>();
    for (const section of this.sections.values()) {
      for (const command of section.commands ?? []) {
        if ("opens" in command) {
          pages.set(command.opens.id, command.opens);
        }
      }
    }
    return pages;
  }

  get currentPageId(): string | null {
    return this.pageStack.at(-1) ?? null;
  }

  get currentPage(): CommandMenuPage | null {
    return this.currentPageId === null ? null : (this.pagesById.get(this.currentPageId) ?? null);
  }

  private get sectionsOnPage(): readonly CommandMenuSection[] {
    return this.orderedSections.filter((section) => (section.page ?? null) === this.currentPageId);
  }

  /** Sections whose server search should run for the current text. */
  get searchableSections(): readonly CommandMenuSection[] {
    if (!this.isOpen) {
      return [];
    }
    return this.sectionsOnPage.filter((section) => {
      const minLength =
        section.minSearchLength ?? (section.page ? 0 : FIRST_PAGE_MIN_SEARCH_LENGTH);
      return section.search && this.trimmedQuery.length >= minLength;
    });
  }

  get isSearching() {
    return this.hasSearchStatus("loading") || this.hasSectionStatus("loading");
  }

  get hasSearchError() {
    return this.hasSearchStatus("error") || this.hasSectionStatus("error");
  }

  private hasSearchStatus(status: SearchState["status"]) {
    return [...this.searches.values()].some((search) => search.status === status);
  }

  /** The first page stays quiet until someone types, because it has commands to show already. */
  private hasSectionStatus(status: CommandMenuSection["status"]) {
    return (
      (this.trimmedQuery !== "" || this.currentPageId !== null) &&
      this.sectionsOnPage.some((section) => section.status === status)
    );
  }

  get visibleSections(): readonly CommandMenuVisibleSection[] {
    return this.trimmedQuery ? this.rankedSections : this.browsingSections;
  }

  get visibleCommandCount() {
    return this.visibleSections.reduce((count, section) => count + section.commands.length, 0);
  }

  /** The list highlights its first command by itself, before anything reports a highlight. */
  get highlightedCommand(): CommandMenuCommand | null {
    const commands = this.visibleSections
      .flatMap((section) => section.commands.map(({ command }) => command))
      .filter((command) => !command.disabled);
    return commands.find((command) => command.id === this.highlightedId) ?? commands[0] ?? null;
  }

  private get recentCommands(): readonly CommandMenuVisibleCommand[] {
    if (this.currentPageId !== null) {
      return [];
    }
    const registered = new Map<string, CommandMenuVisibleCommand>();
    for (const { sectionId, command } of this.openedResults.values()) {
      const section = this.sections.get(sectionId);
      if (section) {
        registered.set(command.id, { command, origin: section.label });
      }
    }
    for (const section of this.sections.values()) {
      const pageTitle = section.page ? this.pagesById.get(section.page)?.title : undefined;
      if (section.page && !pageTitle) {
        continue;
      }
      for (const command of section.commands ?? []) {
        // Two pages can share a name, such as a project's Overview and the workspace's.
        registered.set(command.id, { command, origin: pageTitle ?? section.label });
      }
    }
    return this.recentIds
      .flatMap((id) => registered.get(id) ?? [])
      .filter(({ command }) => !command.disabled)
      .slice(0, MAX_RECENT_SHOWN);
  }

  /** Before typing: recent commands, then every section. A command shows once. */
  private get browsingSections(): readonly CommandMenuVisibleSection[] {
    const recent = this.recentCommands;
    const recentIds = new Set(recent.map(({ command }) => command.id));
    return [
      { id: COMMAND_MENU_RECENT_SECTION_ID, label: null, commands: recent },
      ...this.sectionsOnPage.map((section) => ({
        id: section.id,
        label: section.label,
        commands: [
          ...(section.commands ?? []).filter((command) => !command.searchOnly),
          ...(this.searches.get(section.id)?.commands ?? []),
        ]
          .filter((command) => !recentIds.has(command.id))
          .slice(0, MAX_ROWS_PER_SECTION)
          .map((command) => ({ command })),
      })),
    ].filter((section) => section.commands.length > 0);
  }

  /** While typing: best match first, across sections and the pages below this one. */
  private get rankedSections(): readonly CommandMenuVisibleSection[] {
    const nested =
      this.currentPageId === null
        ? this.orderedSections.filter((section) => section.page && this.pagesById.has(section.page))
        : [];
    return [
      ...this.sectionsOnPage.map((section) => this.rankSection(section)),
      ...nested.map((section) =>
        this.rankSection(section, this.pagesById.get(section.page ?? "")?.title),
      ),
    ]
      .filter((section) => section.commands.length > 0)
      .sort((left, right) => right.score - left.score || right.priority - left.priority);
  }

  private rankSection(section: CommandMenuSection, pageTitle?: string): RankedSection {
    const query = this.trimmedQuery;
    const context = pageTitle ?? section.label;
    const scored = (section.commands ?? [])
      .map((command) => {
        const score = scoreCommand(command, context, query);
        const recent = this.recentIds.includes(command.id) ? RECENT_SCORE_BONUS : 0;
        return { command, score: score && score + recent };
      })
      .filter(({ score }) => score > 0)
      .sort((left, right) => right.score - left.score);
    const localIds = new Set(scored.map(({ command }) => command.id));
    // The server already decided that these match, even when the text alone does not show why.
    const found = pageTitle
      ? []
      : (this.searches.get(section.id)?.commands ?? [])
          .filter((command) => !localIds.has(command.id))
          .map((command) => ({
            command,
            score: scoreCommand(command, context, query) * FOUND_WEIGHT,
          }));
    const commands = [...scored, ...found].slice(0, MAX_ROWS_PER_SECTION);
    return {
      id: section.id,
      label: pageTitle ?? section.label,
      priority: section.priority ?? 0,
      score: Math.max(0, ...commands.map(({ score }) => score)),
      commands: commands.map(({ command }) => ({ command })),
    };
  }
}
