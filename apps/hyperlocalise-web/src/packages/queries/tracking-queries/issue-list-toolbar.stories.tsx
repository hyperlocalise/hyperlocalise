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
import { useState, type ReactNode } from "react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { PlusIcon } from "@phosphor-icons/react";
import { expect, fn, userEvent, within } from "storybook/test";

import { Button } from "@/components/ui/button";

import type { SavedView, SavedViewFormat } from "@/packages/workspace/saving-views/saved-view";
import {
  savedViewFixture,
  useMemorySavedViewsSource,
} from "@/packages/workspace/saving-views/saved-views.fixture";
import { useSavedViews } from "@/packages/workspace/saving-views/use-saved-views";

import {
  clearIssueListFilters,
  DEFAULT_ISSUE_LIST_STATE,
  type IssueListState,
} from "./issue-list-state";
import { IssueListToolbar } from "./issue-list-toolbar";

const defaultState = DEFAULT_ISSUE_LIST_STATE;

/** The app keeps a view as the list's address. Here it is the state itself. */
const viewFormat: SavedViewFormat<IssueListState> = {
  write: ({ search, sort, sortDir, ...filters }) =>
    Object.fromEntries(
      Object.entries({
        ...filters,
        search: search || undefined,
        sort: sort === defaultState.sort ? undefined : sort,
        sortDir: sortDir === defaultState.sortDir ? undefined : sortDir,
      }).flatMap(([key, value]) => (value ? [[key, value]] : [])),
    ),
  read: (saved) => ({ ...defaultState, ...(saved as Partial<IssueListState>) }),
  isWorthSaving: (written) => Object.keys(written).some((key) => key !== "view"),
};

const projectLocales = ["fr-FR", "de-DE", "es-ES"];

function ToolbarStory({
  initialState = defaultState,
  locales = projectLocales,
  actions,
  initialViews = [],
  onStateChange = fn(),
  onClearFilters = fn(),
}: {
  initialState?: IssueListState;
  locales?: string[];
  actions?: ReactNode;
  initialViews?: SavedView[];
  onStateChange?: (patch: Partial<IssueListState>) => void;
  onClearFilters?: () => void;
}) {
  const [state, setState] = useState(initialState);
  const [searchDraft, setSearchDraft] = useState(initialState.search);

  const savedViews = useSavedViews({
    source: useMemorySavedViewsSource(initialViews),
    format: viewFormat,
    state,
    onOpen: (next) => {
      setState(next);
      setSearchDraft(next.search);
    },
  });

  return (
    <IssueListToolbar
      state={state}
      searchDraft={searchDraft}
      onSearchDraftChange={setSearchDraft}
      onStateChange={(patch) => {
        onStateChange(patch);
        setState((current) => ({ ...current, ...patch }));
      }}
      onClearFilters={() => {
        onClearFilters();
        setState(clearIssueListFilters);
        setSearchDraft("");
      }}
      savedViews={savedViews}
      projects={[
        { id: "project_website", name: "Website localization" },
        { id: "project_mobile", name: "Mobile app" },
      ]}
      locales={locales}
      actions={actions}
    />
  );
}

const meta = {
  title: "Packages/Queries/Tracking queries/Issue List Toolbar",
  component: ToolbarStory,
  parameters: {
    layout: "padded",
  },
  args: {
    onStateChange: fn(),
    onClearFilters: fn(),
  },
} satisfies Meta<typeof ToolbarStory>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("button", { name: "All open", pressed: true }),
    ).toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: "Filter" })).toBeInTheDocument();
    await userEvent.click(canvas.getByRole("button", { name: "Search" }));
    await expect(canvas.getByPlaceholderText(/Search ID, title/i)).toBeInTheDocument();
  },
};

export const WithActions: Story = {
  args: {
    actions: (
      <Button type="button" size="compact">
        <PlusIcon data-icon="inline-start" />
        Query
      </Button>
    ),
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("button", { name: "Query" })).toBeInTheDocument();
  },
};

/** Saves filters as a view, opens it again, changes it and updates it. */
export const SavedViews: Story = {
  args: {
    initialState: { ...defaultState, priority: "P1", issueType: "qa_failure" },
    initialViews: [
      savedViewFixture({
        id: "view_mistakes",
        name: "Source mistakes",
        icon: { type: "icon", name: "bug", color: "rose" },
        state: { view: "all_open", issueType: "source_mistake" },
      }),
    ],
  },
  play: async ({ canvas }) => {
    const view = (name: string | RegExp, pressed: boolean) =>
      canvas.findByRole("button", { name, pressed });

    await userEvent.click(canvas.getByRole("button", { name: "Save view" }));
    await userEvent.type(
      canvas.getByRole("textbox", { name: "View name" }),
      "Failed checks{Enter}",
    );
    await view("Failed checks", true);
    await expect(canvas.getByRole("button", { name: "New view" })).toBeVisible();

    await userEvent.click(canvas.getByRole("button", { name: "Source mistakes" }));
    await view("Source mistakes", true);
    await expect(canvas.queryByText("P1")).toBeNull();

    // A built-in view takes the saved view's filters off again.
    await userEvent.click(canvas.getByRole("button", { name: "All open" }));
    await view("All open", true);
    await expect(canvas.getByRole("button", { name: "New view" })).toBeVisible();

    await userEvent.click(canvas.getByRole("button", { name: "Failed checks" }));
    await view("Failed checks", true);
    await userEvent.click(canvas.getByRole("button", { name: "Remove Priority filter" }));
    await view(/Failed checks.*changed/, false);
    await userEvent.click(canvas.getByRole("button", { name: "Update “Failed checks”" }));
    await view("Failed checks", true);
  },
};

export const FilterMenuOpen: Story = {
  play: async ({ canvas, canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(canvas.getByRole("button", { name: "Filter" }));
    await expect(await body.findByRole("menuitem", { name: "Status" })).toBeInTheDocument();
    await expect(body.getByRole("menuitem", { name: "Language" })).toBeInTheDocument();
    await expect(body.getByRole("menuitem", { name: "Project" })).toBeInTheDocument();
  },
};

export const LocaleFilter: Story = {
  play: async ({ canvas, canvasElement, args }) => {
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(canvas.getByRole("button", { name: "Filter" }));
    await userEvent.click(await body.findByRole("menuitem", { name: "Language" }));
    await userEvent.click(
      await body.findByRole("menuitemcheckbox", { name: /French \(France\)/i }),
    );

    await expect(args.onStateChange).toHaveBeenCalledWith({ locale: "fr-FR" });
    await expect(
      canvas.getByRole("button", { name: "Remove Language filter" }).parentElement,
    ).toHaveTextContent("fr-FR");
  },
};

export const ActiveChips: Story = {
  args: {
    initialState: {
      ...defaultState,
      status: "open",
      priority: "P1",
      locale: "de-DE",
      search: "checkout",
    },
  },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("button", { name: "Remove Status filter" }).parentElement,
    ).toHaveTextContent("Open");
    await expect(
      canvas.getByRole("button", { name: "Remove Priority filter" }).parentElement,
    ).toHaveTextContent("P1");
    await expect(
      canvas.getByRole("button", { name: "Remove Language filter" }).parentElement,
    ).toHaveTextContent("de-DE");
    await expect(
      canvas.getByRole("button", { name: "Remove Search filter" }).parentElement,
    ).toHaveTextContent("checkout");
    await expect(canvas.getByRole("button", { name: "Clear" })).toBeInTheDocument();
    await expect(canvas.getByRole("searchbox", { name: "Search" })).toHaveValue("checkout");
  },
};
