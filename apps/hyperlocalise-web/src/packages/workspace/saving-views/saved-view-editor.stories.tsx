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
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { useState } from "react";
import { expect, userEvent, waitFor, within } from "storybook/test";

import { useFailureNotice } from "@/components/ui/failure-notice";
import { Rows } from "@/components/ui/layout/rows";
import {
  ViewToolbar,
  ViewToolbarActiveFilters,
  ViewToolbarControls,
  ViewToolbarFilterMenu,
} from "@/components/ui/view-toolbar";

import type { SavedView, SavedViewFormat } from "./saved-view";
import { SavedViewEditor } from "./saved-view-editor";
import { savedViewFixture, useMemorySavedViewsSource } from "./saved-views.fixture";
import { useSavedViews } from "./use-saved-views";
import { ViewToolbarSavedViews } from "./view-toolbar-saved-views";

type State = { status?: string };
const format: SavedViewFormat<State> = {
  write: (state) => state,
  read: ({ status }) => ({ status: status as string | undefined }),
};
const STATUSES = [
  { value: "untranslated", label: "Untranslated" },
  { value: "needs_review", label: "Needs review" },
  { value: "rejected", label: "Rejected" },
];

function List({
  views,
  initialState = {},
  failsToSave = false,
}: {
  views: SavedView[];
  initialState?: State;
  failsToSave?: boolean;
}) {
  const [state, setState] = useState(initialState);
  const failure = useFailureNotice();
  const source = useMemorySavedViewsSource(views);
  const refuse = () => {
    failure.show(
      "Couldn't save the view",
      "This list holds 50 saved views. Delete one to save another.",
    );
    return Promise.resolve(false);
  };
  const savedViews = useSavedViews({
    source: failsToSave ? { ...source, create: refuse, update: refuse, failure } : source,
    format,
    state,
    onOpen: setState,
  });
  const status = STATUSES.find((option) => option.value === state.status);
  return (
    <Rows spacing="0">
      <ViewToolbar variant="page">
        <ViewToolbarSavedViews
          savedViews={savedViews}
          views={[{ id: "all", label: "All strings", kind: "system" }]}
          selectedViewId="all"
          onSelectView={(_, fromSaved) => {
            if (fromSaved) setState({});
          }}
        />
        <ViewToolbarControls>
          <ViewToolbarFilterMenu
            categories={[{ id: "status", label: "Status", options: STATUSES }]}
            selectedValues={status ? { status: [status.value] } : {}}
            onToggleValue={(_, value) =>
              setState((current) => ({ status: current.status === value ? undefined : value }))
            }
            activeCount={status ? 1 : 0}
          />
        </ViewToolbarControls>
      </ViewToolbar>
      <SavedViewEditor savedViews={savedViews} />
      <ViewToolbarActiveFilters
        variant="page"
        filters={
          status
            ? [{ id: "status", field: "status", fieldLabel: "Status", valueLabel: status.label }]
            : []
        }
        onRemove={() => setState({})}
        onClearAll={() => setState({})}
      />
    </Rows>
  );
}

const meta = {
  title: "Packages/Workspace/Saving views/Saved View Editor",
  component: List,
  tags: ["autodocs"],
  args: {
    views: [
      savedViewFixture({
        id: "review",
        name: "Waiting for review",
        description: "What Noor checks every morning",
        icon: { type: "icon", name: "eye", color: "peach" },
        state: { status: "needs_review" },
      }),
      savedViewFixture({ id: "plain", name: "To do", state: { status: "untranslated" } }),
    ],
  },
} satisfies Meta<typeof List>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Views with an icon and a color of their own, and one with the bookmark. */
export const Default: Story = {};

/** Pick an icon and a color, name the view and choose its filters, in any order. */
export const NewView: Story = {
  play: async ({ canvas, canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(canvas.getByRole("button", { name: "New view" }));
    await userEvent.type(canvas.getByRole("textbox", { name: "View name" }), "Sent back");
    await expect(canvas.getByRole("button", { name: "Create view" })).toBeDisabled();

    await userEvent.click(canvas.getByRole("button", { name: "Icon and color" }));
    await userEvent.click(await body.findByRole("radio", { name: "Rose" }));
    await userEvent.click(body.getByRole("button", { name: "warning" }));
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(body.queryByRole("radio", { name: "Rose" })).toBeNull());

    await userEvent.click(canvas.getByRole("button", { name: "Filter" }));
    await userEvent.type(await body.findByRole("textbox", { name: "Filter by…" }), "rejected");
    await userEvent.keyboard("{Enter}{Escape}");
    const create = canvas.getByRole("button", { name: "Create view" });
    await waitFor(() => expect(create).toBeEnabled());
    await userEvent.click(create);
    await expect(
      await canvas.findByRole("button", { name: "Sent back", pressed: true }),
    ).toBeVisible();
    await expect(canvas.queryByRole("form")).toBeNull();
  },
};

/** The view's filters open with the form, so both can change. */
export const EditView: Story = {
  play: async ({ canvas, canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(canvas.getByRole("button", { name: "Options for Waiting for review" }));
    await userEvent.click(await body.findByRole("menuitem", { name: "Edit view" }));
    const name = await canvas.findByRole("textbox", { name: "View name" });
    await waitFor(() => expect(body.queryByRole("menu")).toBeNull());
    await waitFor(() => expect(name).toHaveFocus());
    await expect(canvas.getByText("Needs review")).toBeVisible();
  },
};

/** Another view has this name already. */
export const NameTaken: Story = {
  args: { initialState: { status: "rejected" } },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Save view" }));
    await userEvent.type(canvas.getByRole("textbox", { name: "View name" }), "to do");
    await expect(await canvas.findByText("You already have a view with this name.")).toBeVisible();
  },
};

/** The form stays open with what was typed, and says why the view was not saved. */
export const NotSaved: Story = {
  args: { initialState: { status: "rejected" }, failsToSave: true },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Save view" }));
    const name = canvas.getByRole("textbox", { name: "View name" });
    await userEvent.type(name, "Sent back");
    await userEvent.click(canvas.getByRole("button", { name: "Create view" }));
    await expect(await canvas.findByRole("alert")).toHaveTextContent("Couldn't save the view");
    await expect(name).toHaveValue("Sent back");
  },
};
