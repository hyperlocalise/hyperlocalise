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
import { observer } from "mobx-react-lite";
import { useState } from "react";
import { expect, userEvent, within } from "storybook/test";

import type { SavedView } from "@/packages/workspace/saving-views/saved-view";
import {
  savedViewFixture,
  useMemorySavedViewsSource,
} from "@/packages/workspace/saving-views/saved-views.fixture";
import { useSavedViews } from "@/packages/workspace/saving-views/use-saved-views";

import { JobToolbar } from "@/packages/jobs/tracking-jobs/job-toolbar";
import { jobsListViewFormat, type JobsListKind } from "./jobs-list-url-state";
import { JobsPageStore } from "./jobs-page-store";

const formats = {
  workspace: jobsListViewFormat("workspace"),
  project: jobsListViewFormat("project"),
  personal: jobsListViewFormat("personal"),
};

const StoryToolbar = observer(function StoryToolbar({
  kind,
  search = "",
  initialViews,
}: {
  kind: JobsListKind;
  search?: string;
  initialViews?: SavedView[];
}) {
  const [store] = useState(
    () =>
      new JobsPageStore(
        kind === "project" ? "project_website" : undefined,
        new URLSearchParams(search),
      ),
  );
  const savedViews = useSavedViews({
    source: useMemorySavedViewsSource(initialViews),
    format: formats[kind],
    state: store.shownState,
    onOpen: (state) => store.openView(state),
  });
  return (
    <JobToolbar
      searchDraft={store.searchDraft}
      onSearchDraftChange={(value) => store.setSearchDraft(value)}
      statusFilter={store.statusFilter}
      onStatusFilterChange={(status) => store.setStatusFilter(status)}
      onClearFilters={() => store.clearFilters()}
      showStatusFilter={store.showStatusFilter}
      availableOnly={store.availableOnly}
      onAvailableOnlyChange={(value) => store.setAvailableOnly(value)}
      savedViews={savedViews}
    />
  );
});

const meta = {
  title: "App/Jobs/Toolbar",
  component: StoryToolbar,
  parameters: { layout: "padded" },
  args: { kind: "workspace" },
} satisfies Meta<typeof StoryToolbar>;

export default meta;
type Story = StoryObj<typeof meta>;

const toReview = savedViewFixture({
  id: "view_review",
  name: "To review",
  icon: { type: "icon", name: "eye", color: "sky" },
  state: { status: "waiting_for_review" },
});

/** Saves the filters as a view, opens another one, and clears it. */
export const SavedViews: Story = {
  args: { search: "status=failed", initialViews: [toReview] },
  play: async ({ canvas }) => {
    const view = (name: string, pressed: boolean) => canvas.findByRole("button", { name, pressed });
    await userEvent.click(canvas.getByRole("button", { name: "Save view" }));
    await userEvent.type(canvas.getByRole("textbox", { name: "View name" }), "Went wrong{Enter}");
    await view("Went wrong", true);

    await userEvent.click(canvas.getByRole("button", { name: "To review" }));
    await view("To review", true);
    await expect(
      canvas.getByRole("button", { name: "Status: Waiting for review. Change" }),
    ).toBeInTheDocument();

    await userEvent.click(canvas.getByRole("button", { name: "Clear" }));
    await view("To review", false);
  },
};

/** The board has a column for each status, so its menu leaves Status out. A view with one opens the list. */
export const SavedViewsOnTheBoard: Story = {
  args: { kind: "project", initialViews: [toReview] },
  play: async ({ canvas, canvasElement }) => {
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(canvas.getByRole("button", { name: "Filter" }));
    await expect(await body.findByRole("menuitem", { name: "Availability" })).toBeInTheDocument();
    await expect(body.queryByRole("menuitem", { name: "Status" })).toBeNull();
    await userEvent.keyboard("{Escape}");

    await userEvent.click(canvas.getByRole("button", { name: "To review" }));
    await expect(
      await canvas.findByRole("button", { name: "Status: Waiting for review. Change" }),
    ).toBeInTheDocument();
  },
};
