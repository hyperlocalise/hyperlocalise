// @vitest-environment happy-dom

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
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { CommandMenuController } from "./command-menu-controller";
import {
  COMMAND_MENU_PRIORITY,
  CommandMenuStore,
  type CommandMenuCommand,
  type CommandMenuSection,
} from "./command-menu-store";

const command = (id: string, label: string, extra: Partial<CommandMenuCommand> = {}) =>
  ({ id, label, run: () => {}, ...extra }) as CommandMenuCommand;

const goTo: CommandMenuSection = {
  id: "go-to",
  label: "Go to",
  commands: [
    command("inbox", "Inbox"),
    command("glossaries", "Glossaries", { keywords: ["terms"] }),
    command("settings", "Settings"),
    command("project", "Website", { searchOnly: true }),
  ],
};

const preferences: CommandMenuSection = {
  id: "preferences",
  label: "Preferences",
  priority: COMMAND_MENU_PRIORITY.low,
  commands: [{ id: "theme", label: "Change theme", opens: { id: "theme", title: "Theme" } }],
};

const themes: CommandMenuSection = {
  id: "themes",
  label: "Theme",
  page: "theme",
  commands: [command("light", "Light"), command("dark", "Dark")],
};

function openStore(...sections: CommandMenuSection[]) {
  const store = new CommandMenuStore();
  sections.forEach((section) => store.registerSection(section));
  store.open();
  return store;
}

function visible(store: CommandMenuStore) {
  return store.visibleSections.map((section) => [
    section.id,
    ...section.commands.map((entry) => entry.command.id),
  ]);
}

describe("CommandMenuStore", () => {
  it("lists page commands first and leaves out nested and search-only commands", () => {
    const store = openStore(preferences, goTo, themes, {
      id: "page",
      label: "This project",
      priority: COMMAND_MENU_PRIORITY.page,
      commands: [command("files", "Files")],
    });

    expect(visible(store)).toEqual([
      ["page", "files"],
      ["go-to", "inbox", "glossaries", "settings"],
      ["preferences", "theme"],
    ]);
  });

  it("keeps a section in place when it registers again, and ignores the old disposer", () => {
    const store = new CommandMenuStore();
    const dispose = store.registerSection(goTo);
    store.registerSection({ id: "other", label: "Other", commands: [command("x", "X")] });
    store.registerSection({ ...goTo, commands: [command("inbox", "Inbox")] });
    dispose();

    expect(visible(store)).toEqual([
      ["go-to", "inbox"],
      ["other", "x"],
    ]);
  });

  it("removes a feature's commands when it unregisters", () => {
    const store = new CommandMenuStore();
    store.registerSection(goTo)();
    expect(visible(store)).toEqual([]);
  });

  it("finds commands by label, keyword and search-only entries", () => {
    const store = openStore(goTo);
    store.setQuery("terms");
    expect(visible(store)).toEqual([["go-to", "glossaries"]]);
    store.setQuery("web");
    expect(visible(store)).toEqual([["go-to", "project"]]);
    store.setQuery("zzz");
    expect(visible(store)).toEqual([]);
  });

  it("puts the section with the best match first, whatever its priority", () => {
    const store = openStore(goTo, preferences);
    store.setQuery("change");
    expect(visible(store)[0]).toEqual(["preferences", "theme"]);
  });

  it("finds commands inside nested pages, in any word order", () => {
    const store = openStore(goTo, preferences, themes);
    for (const query of ["dark", "theme dark", "dark theme"]) {
      store.setQuery(query);
      expect(visible(store)[0]?.slice(0, 2)).toEqual(["themes", "dark"]);
    }
  });

  it("shows only a page's own commands once it is open", () => {
    const store = openStore(goTo, preferences, themes);
    store.setPageStack(["theme"]);
    expect(store.currentPage?.title).toBe("Theme");
    expect(visible(store)).toEqual([["themes", "light", "dark"]]);
  });

  it("shows recent commands once, newest first, and skips ones that are gone", () => {
    const store = openStore(goTo, preferences, themes);
    store.restoreRecent(["missing", "settings"]);
    store.rememberCommand("dark");
    store.rememberCommand("settings");

    expect(visible(store)).toEqual([
      ["recent", "settings", "dark"],
      ["go-to", "inbox", "glossaries"],
      ["preferences", "theme"],
    ]);
  });

  it("prefers a recent command between equal matches", () => {
    const store = openStore({
      id: "a",
      label: "A",
      commands: [command("one", "New file"), command("two", "New term")],
    });
    store.rememberCommand("two");
    store.setQuery("new");
    expect(visible(store)).toEqual([["a", "two", "one"]]);
  });

  it("runs the chosen action only after the menu is gone, and drops it on reopen", () => {
    const store = openStore(goTo);
    const action = vi.fn();
    store.closeThen(action);
    expect(store.isOpen).toBe(false);
    expect(action).not.toHaveBeenCalled();
    store.finishClose();
    store.finishClose();
    expect(action).toHaveBeenCalledTimes(1);

    store.closeThen(action);
    store.open();
    store.finishClose();
    expect(action).toHaveBeenCalledTimes(1);
  });

  it("opens fresh", () => {
    const store = openStore(goTo, preferences, themes);
    store.setQuery("dark");
    store.setPageStack(["theme"]);
    store.close();
    store.open();
    expect(store.query).toBe("");
    expect(store.currentPageId).toBeNull();
  });
});

describe("CommandMenuController", () => {
  let store: CommandMenuStore;
  let controller: CommandMenuController;

  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
    store = new CommandMenuStore();
    controller = new CommandMenuController(store, "acme");
    controller.start();
  });

  afterEach(() => {
    controller.dispose();
    vi.useRealTimers();
    localStorage.clear();
  });

  it("searches once typing pauses, from two characters on the first page", async () => {
    const search = vi.fn(async (query: string) => [command("job", `Job ${query}`)]);
    store.registerSection({ id: "jobs", label: "Jobs", search });
    store.open();
    store.setQuery("a");
    await vi.advanceTimersByTimeAsync(500);
    expect(search).not.toHaveBeenCalled();

    store.setQuery("ab");
    store.setQuery("abc");
    expect(store.isSearching).toBe(true);
    await vi.advanceTimersByTimeAsync(500);
    expect(search).toHaveBeenCalledTimes(1);
    expect(search.mock.calls[0]?.[0]).toBe("abc");
    expect(store.isSearching).toBe(false);
    expect(visible(store)).toEqual([["jobs", "job"]]);
  });

  it("keeps an opened search result in Recent while its section is there", async () => {
    const link: CommandMenuCommand = { id: "job", label: "Job", href: "/jobs/1" };
    const search = vi.fn().mockResolvedValue([link, command("retry", "Retry job")]);
    const unregister = store.registerSection({ id: "jobs", label: "Jobs", search });
    store.open();
    store.setQuery("job");
    await vi.advanceTimersByTimeAsync(200);
    store.rememberCommand("retry");
    store.rememberCommand("job");
    store.close();

    store.open();
    expect(visible(store)).toEqual([["recent", "job"]]);
    unregister();
    expect(visible(store)).toEqual([]);
  });

  it("puts late results below rows that match as well, and above worse ones", async () => {
    store.registerSection(goTo);
    store.registerSection({
      id: "content",
      label: "Content",
      priority: COMMAND_MENU_PRIORITY.page,
      search: async () => [command("found", "Inbox"), command("exact", "Box")],
    });
    store.open();
    store.setQuery("inbox");
    await vi.advanceTimersByTimeAsync(200);
    expect(visible(store).map(([id]) => id)).toEqual(["go-to", "content"]);

    store.setQuery("box");
    await vi.advanceTimersByTimeAsync(200);
    expect(visible(store).map(([id]) => id)).toEqual(["content", "go-to"]);
  });

  it("drops an answer that arrives after a newer search", async () => {
    const answers = new Map<string, (commands: CommandMenuCommand[]) => void>();
    store.registerSection({
      id: "jobs",
      label: "Jobs",
      search: (query) => new Promise((resolve) => answers.set(query, resolve)),
    });
    store.open();
    store.setQuery("old");
    await vi.advanceTimersByTimeAsync(200);
    store.setQuery("new");
    await vi.advanceTimersByTimeAsync(200);
    answers.get("new")?.([command("new", "New")]);
    answers.get("old")?.([command("old", "Old")]);
    await vi.advanceTimersByTimeAsync(0);
    expect(visible(store)).toEqual([["jobs", "new"]]);
  });

  it("clears results when the text gets too short, and reports a failed search", async () => {
    const search = vi.fn().mockResolvedValueOnce([command("job", "Job")]);
    store.registerSection({ id: "jobs", label: "Jobs", search });
    store.open();
    store.setQuery("job");
    await vi.advanceTimersByTimeAsync(200);
    store.setQuery("");
    expect(visible(store)).toEqual([]);

    search.mockRejectedValueOnce(new Error("offline"));
    store.setQuery("jobs");
    await vi.advanceTimersByTimeAsync(200);
    expect(store.hasSearchError).toBe(true);
    expect(store.isSearching).toBe(false);

    search.mockResolvedValueOnce([command("job", "Job")]);
    store.retry();
    await vi.advanceTimersByTimeAsync(200);
    expect(store.hasSearchError).toBe(false);
    expect(visible(store)).toEqual([["jobs", "job"]]);
  });

  it("reports sections that load their own commands once someone types, and retries them", () => {
    const onRetry = vi.fn();
    const projects = { id: "projects", label: "Projects", onRetry };
    store.registerSection({ ...projects, status: "loading" });
    store.open();
    expect(store.isSearching).toBe(false);
    store.setQuery("site");
    expect(store.isSearching).toBe(true);

    store.registerSection({ ...projects, status: "error" });
    expect(store.isSearching).toBe(false);
    expect(store.hasSearchError).toBe(true);
    store.retry();
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("keeps recent commands per workspace", () => {
    store.registerSection(goTo);
    store.rememberCommand("inbox");
    controller.dispose();

    const restored = new CommandMenuStore();
    const next = new CommandMenuController(restored, "acme");
    next.start();
    expect(restored.recentIds).toEqual(["inbox"]);
    next.dispose();

    const other = new CommandMenuStore();
    const otherController = new CommandMenuController(other, "beta");
    otherController.start();
    expect(other.recentIds).toEqual([]);
    otherController.dispose();
  });
});
