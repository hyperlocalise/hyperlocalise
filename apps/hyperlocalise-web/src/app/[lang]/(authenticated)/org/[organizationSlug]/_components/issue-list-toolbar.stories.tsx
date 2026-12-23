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

import { IssueListToolbar } from "./issue-list-toolbar";
import type { IssueListUrlState } from "./issue-list-url-state";

const defaultState: IssueListUrlState = {
  view: "all_open",
  search: "",
  sort: "status",
  sortDir: "asc",
};

const projectLocales = ["fr-FR", "de-DE", "es-ES"];

function ToolbarStory({
  initialState = defaultState,
  locales = projectLocales,
  actions,
  onStateChange = fn(),
  onClearFilters = fn(),
}: {
  initialState?: IssueListUrlState;
  locales?: string[];
  actions?: ReactNode;
  onStateChange?: (patch: Partial<IssueListUrlState>) => void;
  onClearFilters?: () => void;
}) {
  const [state, setState] = useState(initialState);
  const [searchDraft, setSearchDraft] = useState(initialState.search);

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
        setState({
          view: state.view,
          search: "",
          sort: state.sort,
          sortDir: state.sortDir,
        });
        setSearchDraft("");
      }}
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
  title: "App/Queries/Toolbar",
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
        Issue
      </Button>
    ),
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("button", { name: "Issue" })).toBeInTheDocument();
  },
};

export const FilterMenuOpen: Story = {
  play: async ({ canvas, canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(canvas.getByRole("button", { name: "Filter" }));
    await expect(await body.findByRole("menuitem", { name: "Status" })).toBeInTheDocument();
    await expect(body.getByRole("menuitem", { name: "Locale" })).toBeInTheDocument();
    await expect(body.getByRole("menuitem", { name: "Project" })).toBeInTheDocument();
  },
};

export const LocaleFilter: Story = {
  play: async ({ canvas, canvasElement, args }) => {
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(canvas.getByRole("button", { name: "Filter" }));
    await userEvent.click(await body.findByRole("menuitem", { name: "Locale" }));
    await userEvent.click(
      await body.findByRole("menuitemcheckbox", { name: /French \(France\)/i }),
    );

    await expect(args.onStateChange).toHaveBeenCalledWith({ locale: "fr-FR" });
    await expect(
      canvas.getByRole("button", { name: "Remove Locale filter" }).parentElement,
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
      canvas.getByRole("button", { name: "Remove Locale filter" }).parentElement,
    ).toHaveTextContent("de-DE");
    await expect(
      canvas.getByRole("button", { name: "Remove Search filter" }).parentElement,
    ).toHaveTextContent("checkout");
    await expect(canvas.getByRole("button", { name: "Clear" })).toBeInTheDocument();
    await expect(canvas.getByRole("searchbox", { name: "Search" })).toHaveValue("checkout");
  },
};
