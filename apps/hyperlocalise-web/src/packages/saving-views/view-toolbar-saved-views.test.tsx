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
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { IntlProvider } from "react-intl";
import { expect, it, vi } from "vite-plus/test";

import { ViewToolbarExtensionViews } from "@/components/ui/view-toolbar-connected";
import { ViewToolbarStore } from "@/components/ui/view-toolbar-store";

import type { SavedView, SavedViewFormat } from "./saved-view";
import { SavedViewEditor } from "./saved-view-editor";
import { savedViewFixture, useMemorySavedViewsSource } from "./saved-views.fixture";
import { useSavedViews } from "./use-saved-views";
import { savedViewsExtension, ViewToolbarSavedViews } from "./view-toolbar-saved-views";

type State = { status?: string };
const format: SavedViewFormat<State> = {
  write: (state) => state,
  read: ({ status }) => ({ status: status as string | undefined }),
};
const done = savedViewFixture({ id: "done", name: "Done", state: { status: "done" } });

function List({
  views = [done],
  registry,
  onSelectView = vi.fn(),
}: {
  views?: SavedView[];
  /** Shows the views through a `ViewToolbarStore`, as the content editor does. */
  registry?: ViewToolbarStore;
  onSelectView?: (viewId: string, fromSaved: boolean) => void;
}) {
  const [state, setState] = useState<State>({});
  const savedViews = useSavedViews({
    source: useMemorySavedViewsSource(views),
    format,
    state,
    onOpen: setState,
  });
  useState(() => registry?.register(savedViewsExtension(savedViews)));
  return (
    <IntlProvider locale="en">
      {registry ? (
        <ViewToolbarExtensionViews store={registry} />
      ) : (
        <ViewToolbarSavedViews
          savedViews={savedViews}
          views={[{ id: "all", label: "All", kind: "system" }]}
          selectedViewId="all"
          onSelectView={onSelectView}
        />
      )}
      <SavedViewEditor savedViews={savedViews} />
      <button type="button" onClick={() => setState({ status: "new" })}>
        Only new
      </button>
      <output>{state.status ?? "everything"}</output>
    </IntlProvider>
  );
}

const button = (name: string) => screen.getByRole("button", { name });

it.each([
  ["the views' own component", undefined],
  ["a toolbar that features add to", new ViewToolbarStore()],
])("makes a new view with an icon through %s", async (_, registry) => {
  render(<List registry={registry} />);
  const opener = button("New view");
  opener.focus();
  fireEvent.click(opener);
  expect(opener).toHaveAttribute("aria-expanded", "true");
  const name = screen.getByRole("textbox", { name: "View name" });
  expect(name).toHaveFocus();
  fireEvent.change(name, { target: { value: "New ones" } });
  expect(button("Create view")).toBeDisabled();
  fireEvent.click(button("Only new"));

  fireEvent.click(button("Icon and color"));
  fireEvent.click(await screen.findByRole("button", { name: "bug" }));
  fireEvent.change(screen.getByRole("textbox", { name: "Description (optional)" }), {
    target: { value: "For Noor" },
  });
  // The pill already shows the name.
  expect(opener).toHaveTextContent("New ones");
  await act(async () => fireEvent.click(button("Create view")));

  await waitFor(() => expect(screen.queryByRole("form")).toBeNull());
  const pill = screen.getByRole("button", { name: "New ones", pressed: true });
  expect(pill.querySelector("svg")?.style.getPropertyValue("--project-icon-fg")).toBe("#4E5AD3");
});

it("edits a view from its menu, and Escape leaves it as it was", async () => {
  render(<List />);
  fireEvent.click(button("Options for Done"));
  fireEvent.click(await screen.findByRole("menuitem", { name: "Edit view" }));
  expect(screen.getByRole("form", { name: "Edit “Done”" })).toBeInTheDocument();
  expect(screen.getByText("done")).toBeInTheDocument();
  const name = screen.getByRole("textbox", { name: "View name" });
  fireEvent.change(name, { target: { value: "Finished" } });
  fireEvent.keyDown(name, { key: "Escape" });
  expect(screen.queryByRole("form")).toBeNull();
  expect(screen.getByText("everything")).toBeInTheDocument();
  expect(button("Done")).toBeInTheDocument();
});

it("says whether a built-in view was picked from a saved one", () => {
  const onSelectView = vi.fn();
  render(<List onSelectView={onSelectView} />);
  fireEvent.click(button("All"));
  expect(onSelectView).toHaveBeenLastCalledWith("all", false);
  fireEvent.click(button("Done"));
  fireEvent.click(button("All"));
  expect(onSelectView).toHaveBeenLastCalledWith("all", true);
});
