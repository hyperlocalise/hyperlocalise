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
import { describe, expect, it } from "vite-plus/test";

import { savedViewFixture } from "./saved-views.fixture";
import {
  findViewByName,
  resolveSavedViews,
  savedViewSearchParams,
  type SavedView,
  type SavedViewFormat,
} from "./saved-view";

type State = { status?: string; labels: string[]; excluded?: { ids: string[]; match: string } };

const format: SavedViewFormat<State> = {
  write: ({ status, labels, excluded }) => ({ status, labels, excluded }),
  read: ({ status, labels, excluded, team }) =>
    team
      ? null
      : {
          status: status as string | undefined,
          labels: (labels as string[] | undefined) ?? [],
          excluded: excluded as State["excluded"],
        },
};
const view = (id: string, state: SavedView["state"]): SavedView => savedViewFixture({ id, state });
const resolve = (views: SavedView[], state: State, lastOpenedId: string | null = null) =>
  resolveSavedViews({ views, format, state, lastOpenedId });

describe("resolveSavedViews", () => {
  it("opens the view that holds what the list shows, in any order and without empty fields", () => {
    const views = [
      view("open", { status: "open" }),
      view("mixed", {
        excluded: { match: "any", ids: ["b"] },
        labels: ["a"],
        status: "",
        someday: 1,
      }),
    ];
    expect(resolve(views, { status: "open", labels: [] }).selectedViewId).toBe("open");
    const mixed = resolve(views, { labels: ["a"], excluded: { ids: ["b"], match: "any" } });
    expect(mixed).toMatchObject({ selectedViewId: "mixed", changedViewId: null });
  });

  it("has nothing to save without filters, and something as soon as one is on", () => {
    expect(resolve([], { labels: [] }).isWorthSaving).toBe(false);
    expect(resolve([], { labels: ["a"] }).isWorthSaving).toBe(true);
  });

  it("marks the view that was opened as changed until the filters are cleared", () => {
    const views = [view("open", { status: "open" })];
    const changed = resolve(views, { status: "open", labels: ["a"] }, "open");
    expect(changed).toMatchObject({ selectedViewId: null, changedViewId: "open" });
    expect(changed.items[0]?.changed).toBe(true);
    expect(resolve(views, { labels: [] }, "open").changedViewId).toBeNull();
    expect(resolve(views, { labels: ["a"] }).changedViewId).toBeNull();
  });

  it("keeps the opened one of two views with the same filters", () => {
    const views = [view("first", { status: "open" }), view("second", { status: "open" })];
    const state = { status: "open", labels: [] };
    expect(resolve(views, state).selectedViewId).toBe("first");
    expect(resolve(views, state, "second").selectedViewId).toBe("second");
  });

  it("leaves out views that the list can't show", () => {
    expect(resolve([view("team", { team: "x" })], { labels: [] }).items).toEqual([]);
  });
});

it("finds a view by its name in any case", () => {
  const views = [view("Urgent", {})];
  expect(findViewByName(views, " urgent ")?.id).toBe("Urgent");
  expect(findViewByName(views, "urgen")).toBeUndefined();
});

it("reads text fields as search params and skips the rest", () => {
  expect(savedViewSearchParams({ status: "open", labels: ["a"], n: 1 }).toString()).toBe(
    "status=open",
  );
});
