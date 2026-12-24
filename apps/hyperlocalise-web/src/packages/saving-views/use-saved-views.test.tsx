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
import { act, renderHook } from "@testing-library/react";
import { useState } from "react";
import { expect, it, vi } from "vite-plus/test";

import type { SavedView, SavedViewFormat } from "./saved-view";
import { savedViewsProps, useSavedViews } from "./use-saved-views";

type State = { view: string; status?: string };
const format: SavedViewFormat<State> = {
  write: ({ view, status }) => ({ view: view === "all" ? undefined : view, status }),
  read: ({ view, status }) => ({
    view: (view as string | undefined) ?? "all",
    status: status as string | undefined,
  }),
  isWorthSaving: ({ status }) => Boolean(status),
};
const saved: SavedView[] = [
  { id: "1", name: "Urgent", state: { view: "mine", status: "urgent" } },
  { id: "2", name: "Done", state: { status: "done" } },
];

function setup(views = saved) {
  const source = { views, create: vi.fn(), update: vi.fn(), remove: vi.fn() };
  const onSelectView = vi.fn();
  const { result } = renderHook(() => {
    const [state, setState] = useState<State>({ view: "all" });
    const savedViews = useSavedViews({ source, format, state, onOpen: setState });
    const props = savedViewsProps(savedViews, {
      views: [{ id: "all", label: "All", kind: "system" }],
      selectedViewId: state.view,
      onSelectView,
    });
    return { state, setState, props };
  });
  const changed = () => result.current.props.views.find((view) => view.changed)?.id;
  return { result, source, onSelectView, changed };
}

it("opens a view, notices a change, and saves it back", () => {
  const { result, source, changed } = setup();
  expect(result.current.props).toMatchObject({ selectedViewId: "all", canSave: false });

  act(() => result.current.props.onSelectView("1"));
  expect(result.current.state).toEqual({ view: "mine", status: "urgent" });
  expect(result.current.props).toMatchObject({ selectedViewId: "1", canSave: false });

  act(() => result.current.setState({ view: "mine", status: "new" }));
  expect(changed()).toBe("1");
  expect(result.current.props).toMatchObject({ selectedViewId: "mine", canSave: true });

  act(() => result.current.props.onUpdateSavedView?.("1"));
  expect(source.update).toHaveBeenCalledExactlyOnceWith("1", {
    state: { view: "mine", status: "new" },
  });
});

it("follows a view that a link or a filter opened, and forgets it once filters are cleared", () => {
  const { result, changed } = setup();
  act(() => result.current.setState({ view: "all", status: "done" }));
  expect(result.current.props.selectedViewId).toBe("2");
  act(() => result.current.setState({ view: "all", status: "new" }));
  expect(changed()).toBe("2");
  act(() => result.current.setState({ view: "all" }));
  act(() => result.current.setState({ view: "all", status: "new" }));
  expect(changed()).toBeUndefined();
});

it("replaces a view when its name is used again, and otherwise makes a new one", () => {
  const { result, source } = setup();
  act(() => result.current.setState({ view: "all", status: "new" }));
  act(() => result.current.props.onSaveView?.("URGENT"));
  expect(source.update).toHaveBeenCalledExactlyOnceWith("1", { state: { status: "new" } });
  act(() => result.current.props.onSaveView?.("New ones"));
  expect(source.create).toHaveBeenCalledExactlyOnceWith("New ones", { status: "new" });
});

it("says whether a built-in view was picked from a saved one", () => {
  const { result, onSelectView } = setup();
  act(() => result.current.props.onSelectView("all"));
  expect(onSelectView).toHaveBeenLastCalledWith("all", false);
  act(() => result.current.props.onSelectView("2"));
  act(() => result.current.props.onSelectView("all"));
  expect(onSelectView).toHaveBeenLastCalledWith("all", true);
});
