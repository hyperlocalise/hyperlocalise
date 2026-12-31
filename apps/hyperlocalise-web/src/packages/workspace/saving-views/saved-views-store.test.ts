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
import { autorun } from "mobx";
import { describe, expect, it, vi } from "vite-plus/test";

import type { SavedView, SavedViewFormat } from "./saved-view";
import { savedViewFixture } from "./saved-views.fixture";
import { saveViewDraft, SavedViewsStore, type SavedViewsSource } from "./saved-views-store";

type State = { view: string; status?: string };
const format: SavedViewFormat<State> = {
  write: ({ view, status }) => ({ view: view === "all" ? undefined : view, status }),
  read: ({ view, status }) => ({
    view: (view as string | undefined) ?? "all",
    status: status as string | undefined,
  }),
  isWorthSaving: ({ status }) => Boolean(status),
};
const bug = { type: "icon", name: "bug", color: "rose" } as const;
const saved = [
  savedViewFixture({ id: "1", name: "Urgent", state: { view: "mine", status: "urgent" } }),
  savedViewFixture({ id: "2", name: "Done", state: { status: "done" }, icon: bug }),
];

/** A list that shows what the store opens, and tells the store what it shows. */
function setup({ views = saved, ...rest }: Partial<SavedViewsSource> = {}) {
  const source = {
    views: views as SavedView[],
    create: vi.fn(() => Promise.resolve(true)),
    update: vi.fn(() => Promise.resolve(true)),
    remove: vi.fn(),
    ...rest,
  };
  const list = { state: { view: "all" } as State };
  const input = () => ({ source, format, state: list.state, onOpen: show });
  const store = new SavedViewsStore<State>(input());
  function show(state: State) {
    list.state = state;
    store.sync(input());
  }
  const changed = () => store.items.find((view) => view.changed)?.id;
  return { store, source, list, show, changed, sync: () => store.sync(input()) };
}

describe("views", () => {
  it("opens a view, notices a change, and saves it back", () => {
    const { store, source, list, show, changed } = setup();
    expect(store.hasUnsavedState).toBe(false);

    store.open("1");
    expect(list.state).toEqual({ view: "mine", status: "urgent" });
    expect(store.selectedViewId).toBe("1");

    show({ view: "mine", status: "new" });
    expect(changed()).toBe("1");
    expect(store.hasUnsavedState).toBe(true);
    store.update("1");
    expect(source.update).toHaveBeenCalledExactlyOnceWith("1", {
      state: { view: "mine", status: "new" },
    });
  });

  it("follows a view that a link or a filter opened, and forgets it once filters are cleared", () => {
    const { store, show, changed } = setup();
    show({ view: "all", status: "done" });
    expect(store.selectedViewId).toBe("2");
    show({ view: "all", status: "new" });
    expect(changed()).toBe("2");
    show({ view: "all" });
    show({ view: "all", status: "new" });
    expect(changed()).toBeUndefined();
  });

  it("doesn't tell the toolbar about renders that change nothing", () => {
    const { store, sync } = setup();
    const seen = vi.fn();
    const stop = autorun(() => seen(store.items));
    sync();
    expect(seen).toHaveBeenCalledOnce();
    stop();
  });

  it("offers nothing to save or start until the views are here", () => {
    const { store, show } = setup({ loading: true });
    show({ view: "all", status: "new" });
    expect(store.hasUnsavedState).toBe(false);
    store.startView();
    expect(store.draft).toBeNull();
  });
});

describe("a draft", () => {
  it("saves a new view with the filters that are on when it is saved", async () => {
    const { store, source, show } = setup();
    store.startView();
    store.setDetails({ name: " New ones ", description: "For Noor " });
    expect(store.draftProblem).toBe("nothing-to-save");
    show({ view: "all", status: "new" });
    store.setDetails({ icon: bug });
    expect(store.draftProblem).toBeNull();

    await saveViewDraft(store);
    expect(source.create).toHaveBeenCalledExactlyOnceWith({
      name: "New ones",
      description: "For Noor",
      icon: bug,
      state: { status: "new" },
    });
    expect(store.draft).toBeNull();
  });

  it("needs a name that no other view has", () => {
    const { store, show } = setup();
    show({ view: "all", status: "new" });
    store.startView();
    expect(store.draftProblem).toBe("name-missing");
    store.setDetails({ name: "urgent" });
    expect(store.draftProblem).toBe("name-taken");
    expect(store.startSaving()).toBeNull();
  });

  it("opens the view that is edited, and keeps its own name available", async () => {
    const { store, source, show } = setup();
    store.editView("2");
    expect(store.selectedViewId).toBe("2");
    expect(store.draft).toEqual({
      viewId: "2",
      details: { name: "Done", description: "", icon: bug },
    });
    store.setDetails({ icon: null });
    show({ view: "mine", status: "done" });
    await saveViewDraft(store);
    expect(source.update).toHaveBeenCalledExactlyOnceWith("2", {
      name: "Done",
      description: "",
      icon: null,
      state: { view: "mine", status: "done" },
    });
  });

  it("puts the filters back when it is cancelled", () => {
    const { store, list, show } = setup();
    show({ view: "mine", status: "new" });
    store.editView("2");
    store.cancelDraft();
    expect(store.draft).toBeNull();
    expect(list.state).toEqual({ view: "mine", status: "new" });
  });

  it("stays open with everything typed when saving fails", async () => {
    const answer = Promise.withResolvers<boolean>();
    const { store, show } = setup({ create: () => answer.promise });
    show({ view: "all", status: "new" });
    store.startView();
    store.setDetails({ name: "New ones" });
    const saving = saveViewDraft(store);
    expect(store.saving).toBe(true);
    // A second press while it is being saved does nothing.
    expect(store.startSaving()).toBeNull();
    answer.resolve(false);
    await saving;
    expect(store.saving).toBe(false);
    expect(store.draft?.details.name).toBe("New ones");
  });

  it("closes an edit when another view is opened or the view is deleted", () => {
    const { store, source } = setup();
    store.editView("2");
    store.open("1");
    expect(store.draft).toBeNull();
    store.editView("2");
    store.remove("2");
    expect(store.draft).toBeNull();
    expect(source.remove).toHaveBeenCalledExactlyOnceWith("2");

    // A new view can start from another one's filters.
    store.startView();
    store.open("1");
    expect(store.draft).not.toBeNull();
  });
});

describe("columns", () => {
  const usual = { order: [], widths: {}, hidden: ["due"] };
  const planning = { order: ["due"], widths: { due: 200 }, hidden: [] };
  const wide = { order: ["due"], widths: { due: 300 }, hidden: [] };

  /** A list whose views keep columns: "Urgent" has its own, and "Done" was saved without. */
  function setupColumns() {
    const source = {
      views: [
        { ...saved[0]!, state: { ...saved[0]!.state, columns: planning } },
        saved[1]!,
      ] as SavedView[],
      create: vi.fn((view: Omit<SavedView, "id">) => {
        source.views = [...source.views, { ...view, id: "3" }];
        return Promise.resolve(true);
      }),
      update: vi.fn((id: string, change: Partial<SavedView>) => {
        source.views = source.views.map((view) => (view.id === id ? { ...view, ...change } : view));
        return Promise.resolve(true);
      }),
      remove: vi.fn(),
    };
    let state: State = { view: "all" };
    const input = () => ({ source, format, state, onOpen: show, usualColumns: usual });
    const store = new SavedViewsStore<State>(input());
    function show(next: State) {
      state = next;
      store.sync(input());
    }
    const changed = () => store.items.find((view) => view.changed)?.id;
    return { store, source, show, changed, sync: () => store.sync(input()) };
  }

  it("shows a view's own columns, and the usual ones once it closes", () => {
    const { store, show } = setupColumns();
    expect(store.columns).toBeNull();
    store.open("1");
    expect(store.columns).toEqual(planning);
    store.open("2");
    expect(store.columns).toEqual(usual);
    show({ view: "all" });
    expect(store.columns).toBeNull();
  });

  it("marks the view as changed when a column changes, and saves it back", () => {
    const { store, source, changed, sync } = setupColumns();
    store.open("1");
    store.setColumns(wide);
    expect(store.columns).toEqual(wide);
    expect(store.selectedViewId).toBeNull();
    expect(changed()).toBe("1");
    expect(store.hasUnsavedState).toBe(true);
    // A render of the list keeps the change.
    sync();
    expect(store.columns).toEqual(wide);

    store.update("1");
    sync();
    expect(source.update).toHaveBeenCalledExactlyOnceWith("1", {
      state: { view: "mine", status: "urgent", columns: wide },
    });
    expect(store.selectedViewId).toBe("1");
  });

  it("drops the change when another view or none is opened", () => {
    const { store } = setupColumns();
    store.open("1");
    store.setColumns(wide);
    store.open("2");
    expect(store.columns).toEqual(usual);
    store.open("1");
    expect(store.columns).toEqual(planning);
    store.setColumns(wide);
    store.leave();
    store.open("1");
    expect(store.columns).toEqual(planning);
  });

  it("saves a new view with the columns that show, and opens it", async () => {
    const { store, source, show, sync } = setupColumns();
    // The same filters as "Done", with other columns.
    show({ view: "all", status: "done" });
    store.startView();
    store.setColumns(wide);
    store.setDetails({ name: "Done, wide" });
    await saveViewDraft(store);
    expect(store.columns).toEqual(wide);
    sync();
    expect(source.create.mock.calls[0]![0].state).toEqual({ status: "done", columns: wide });
    expect(store.selectedViewId).toBe("3");
    expect(store.columns).toEqual(wide);
  });

  it("puts the columns back when a draft is cancelled", () => {
    const { store, show } = setupColumns();
    show({ view: "all", status: "new" });
    store.startView();
    expect(store.columns).toEqual(usual);
    store.setColumns(wide);
    store.cancelDraft();
    expect(store.columns).toBeNull();

    store.open("1");
    store.editView("1");
    store.setColumns(wide);
    store.cancelDraft();
    expect(store.columns).toEqual(planning);
  });
});
