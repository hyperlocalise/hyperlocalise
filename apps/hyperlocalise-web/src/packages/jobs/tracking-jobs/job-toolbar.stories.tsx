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
import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, screen, waitFor } from "storybook/test";

import type { JobStatusFilter } from "./job-status";
import { JobToolbar } from "./job-toolbar";

/** The bar with its own search and filters. The app keeps them in the page's address. */
function StoryToolbar({ status = "all" }: { status?: JobStatusFilter }) {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState(status);
  const [availableOnly, setAvailableOnly] = useState(false);
  return (
    <JobToolbar
      searchDraft={search}
      onSearchDraftChange={setSearch}
      statusFilter={statusFilter}
      onStatusFilterChange={setStatusFilter}
      availableOnly={availableOnly}
      onAvailableOnlyChange={setAvailableOnly}
      onClearFilters={() => {
        setSearch("");
        setStatusFilter("all");
        setAvailableOnly(false);
      }}
    />
  );
}

const meta = {
  title: "Packages/Jobs/Tracking jobs/Job Toolbar",
  component: StoryToolbar,
  subcomponents: { JobToolbar },
  tags: ["autodocs"],
} satisfies Meta<typeof StoryToolbar>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** Each filter in use has its own pill, which changes or removes it. */
export const Filtered: Story = {
  args: { status: "failed" },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Clear" }));
    await expect(canvas.queryByRole("button", { name: /^Status: Failed/ })).toBeNull();
    await userEvent.click(canvas.getByRole("button", { name: "Filter" }));
    await waitFor(() =>
      expect(screen.getByRole("menuitem", { name: "Availability" })).toBeVisible(),
    );
    await userEvent.keyboard("{Escape}");
  },
};
