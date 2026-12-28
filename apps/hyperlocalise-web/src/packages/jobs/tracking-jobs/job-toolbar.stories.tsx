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
import { expect, screen, waitFor, within } from "storybook/test";

import { NO_JOB_PLAN_FILTER, type JobPlanFilter } from "./job-plan-filter";
import type { JobStatusFilter } from "./job-status";
import { JobToolbar } from "./job-toolbar";

const people = [
  { userId: "user_mina", name: "Mina Tran" },
  { userId: "user_jonas", name: "Jonas Weber" },
  { userId: "user_aiko", name: "Aiko Mori" },
];

/** The bar with its own search and filters. The app keeps them in the page's address. */
function StoryToolbar({
  status = "all",
  initialPlan = NO_JOB_PLAN_FILTER,
}: {
  status?: JobStatusFilter;
  initialPlan?: JobPlanFilter;
}) {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState(status);
  const [availableOnly, setAvailableOnly] = useState(false);
  const [plan, setPlan] = useState(initialPlan);
  return (
    <JobToolbar
      searchDraft={search}
      onSearchDraftChange={setSearch}
      statusFilter={statusFilter}
      onStatusFilterChange={setStatusFilter}
      availableOnly={availableOnly}
      onAvailableOnlyChange={setAvailableOnly}
      plan={{
        value: plan,
        onChange: setPlan,
        languages: { list: ["fr-FR", "de-DE", "ja-JP", "vi-VN"] },
        people: { list: people, currentUserId: "user_mina" },
        offersProgress: true,
      }}
      onClearFilters={() => {
        setSearch("");
        setStatusFilter("all");
        setAvailableOnly(false);
        setPlan(NO_JOB_PLAN_FILTER);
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

/** Which languages, whose work and what is due. A field takes several values, and dates of your own. */
export const LanguagePersonAndDueDate: Story = {
  args: {
    initialPlan: {
      locales: ["fr-FR", "de-DE"],
      assignees: ["none"],
      due: ["2026-12-01..2026-12-20"],
      progress: [],
    },
  },
  play: async ({ canvas, userEvent }) => {
    // The toolbar's own Filter button comes before the one beside the filters in use.
    await expect(canvas.getByRole("button", { name: /^Assigned to: No one/ })).toBeVisible();
    await expect(canvas.getByRole("button", { name: /^Due date: .*20/ })).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Remove Due date filter" }));

    await userEvent.click(canvas.getAllByRole("button", { name: /^Filter/ })[0]!);
    await userEvent.click(await screen.findByRole("menuitem", { name: "Due date" }));
    const menu = within(document.body);
    await userEvent.click(await menu.findByRole("menuitemcheckbox", { name: "Overdue" }));
    await userEvent.click(menu.getByRole("menuitemcheckbox", { name: "Today" }));
    await expect(menu.getByRole("menuitemcheckbox", { name: "Today" })).toBeChecked();
    await expect(menu.getByRole("menuitemcheckbox", { name: "Overdue" })).toBeChecked();
  },
};

/** How much of a job is translated and approved. Only for our own jobs. */
export const Progress: Story = {
  args: { initialPlan: { ...NO_JOB_PLAN_FILTER, progress: ["not_started"] } },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: /^Progress: Not started/ }));
    await userEvent.click(
      await screen.findByRole("menuitemcheckbox", { name: "Partly translated" }),
    );
    await waitFor(() =>
      expect(screen.getByRole("menuitemcheckbox", { name: "Partly translated" })).toBeChecked(),
    );
  },
};

/** People as they show elsewhere, with the reader first. */
export const AssignedTo: Story = {
  args: { initialPlan: { ...NO_JOB_PLAN_FILTER, assignees: ["me", "user_gone"] } },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: /^Assigned to: / }));
    const options = await screen.findAllByRole("menuitemcheckbox");
    await expect(options.map((option) => option.textContent)).toEqual([
      expect.stringContaining("Me"),
      expect.stringContaining("No one"),
      expect.stringContaining("AI agent"),
      expect.stringContaining("Aiko Mori"),
      expect.stringContaining("Jonas Weber"),
      expect.stringContaining("Unknown person"),
    ]);
  },
};
