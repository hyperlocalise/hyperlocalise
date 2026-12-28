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
import { expect, fn, screen, waitFor, within } from "storybook/test";

import { Rows } from "@/components/ui/layout/rows";
import { SegmentedControl, SegmentedControlItem } from "@/components/ui/segmented-control";
import type { TableSort } from "@/components/ui/table-column-layout";
import { applyTableSettings } from "@/components/ui/use-table-layout";

import { JOB_LIST_TABLE_ID, JobList } from "./job-list";
import {
  manyJobs,
  renderStoryJobLink,
  storyJobEditing,
  storyNow,
  trackedJobs,
  worstCaseJobs,
  worstCasePeople,
} from "./tracked-jobs.fixture";

const meta = {
  title: "Packages/Jobs/Tracking jobs/Job List",
  component: JobList,
  tags: ["autodocs"],
  args: {
    emptyLabel: "No jobs match your search or filters.",
    isLoading: false,
    jobs: trackedJobs,
    now: storyNow,
    renderJobLink: renderStoryJobLink,
    showProject: true,
  },
} satisfies Meta<typeof JobList>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The jobs by the day they last changed. */
export const Default: Story = {};

/** The columns that are off until somebody turns them on. */
export const WithNumbers: Story = {
  beforeEach: () => {
    applyTableSettings({
      layouts: { [JOB_LIST_TABLE_ID]: { shown: ["words", "progress", "comments"] } },
    });
    return () => applyTableSettings({ layouts: { [JOB_LIST_TABLE_ID]: null } });
  },
};

/** With `selection`, people tick jobs to change them together. */
export const Selectable: Story = {
  render: function SelectableJobList(args) {
    const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
    return (
      <JobList
        {...args}
        selection={{
          count: selected.size,
          isSelected: (jobId) => selected.has(jobId),
          onSetMany: (jobIds, isSelected) =>
            setSelected((current) => {
              const next = new Set(current);
              for (const jobId of jobIds) {
                if (isSelected) next.add(jobId);
                else next.delete(jobId);
              }
              return next;
            }),
        }}
      />
    );
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("checkbox", { name: "Select all jobs, Today" }));
    await expect(canvas.getByRole("checkbox", { name: "Select Pricing page" })).toBeChecked();
  },
};

const onAction = fn();

/**
 * A right-click on a job opens its menu, and so does the button at the end of its row. People who
 * manage jobs change the assignee, the due date and more from it.
 */
export const RightClick: Story = {
  args: { editing: storyJobEditing(trackedJobs, { onAction }) },
  play: async ({ canvas, userEvent }) => {
    await userEvent.pointer({ keys: "[MouseRight]", target: canvas.getByText("Pricing page") });
    const menu = await screen.findByRole("menu", { name: "Actions for Pricing page" });
    await waitFor(() =>
      expect(within(menu).getByRole("menuitem", { name: /Assignee Mina Chen/ })).toBeVisible(),
    );
    await userEvent.click(within(menu).getByRole("menuitem", { name: "Remove urgent mark" }));
    await expect(onAction).toHaveBeenCalledWith({ action: "update", changes: { urgent: false } });
  },
};

/** On a selected job, the menu changes every selected job, and says how many. */
export const RightClickOnSelected: Story = {
  args: {
    editing: storyJobEditing(trackedJobs, { selectedIds: ["job-101", "job-103", "job-104"] }),
    selection: {
      count: 3,
      isSelected: (jobId) => ["job-101", "job-103", "job-104"].includes(jobId),
      onSetMany: fn(),
    },
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.pointer({ keys: "[MouseRight]", target: canvas.getByText("Pricing page") });
    const menu = await screen.findByRole("menu", { name: "Actions for 3 selected jobs" });
    await waitFor(() => expect(within(menu).getByText("3 selected jobs")).toBeVisible());
    await expect(within(menu).getByRole("menuitem", { name: /Assignee Mixed/ })).toBeVisible();
    await expect(within(menu).queryByRole("menuitem", { name: "Open job" })).toBeNull();
  },
};

/** The menu with long names, 64 people and every action. Try it at the edges of the window too. */
export const RightClickWorstCase: Story = {
  args: {
    jobs: worstCaseJobs,
    editing: storyJobEditing(worstCaseJobs, {
      people: { list: worstCasePeople, isLoading: false },
    }),
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: /^Actions for Q3-launch/ }));
    const assignee = await screen.findByRole("menuitem", { name: /^Assignee Aleksandra/ });
    await userEvent.click(assignee);
    await waitFor(() => expect(screen.getByRole("menuitemradio", { name: "J" })).toBeVisible());
  },
};

/**
 * With `onSortChange`, the headings sort. By another column than Updated the jobs are one list, not
 * one for each day.
 */
export const Sorted: Story = {
  render: function SortableJobList(args) {
    const [sort, setSort] = useState<TableSort | null>({ columnId: "due", descending: false });
    return <JobList {...args} sort={sort} onSortChange={setSort} />;
  },
  play: async ({ canvas, canvasElement, userEvent }) => {
    const names = () =>
      [...canvasElement.querySelectorAll("tbody th a")].map((link) => link.textContent);
    const heading = (name: string) => canvas.getByRole("columnheader", { name });
    const today = () => canvas.queryByRole("button", { name: /Today/ });
    await expect(names().slice(0, 2)).toEqual(["Legal terms", "Pricing page"]);
    await expect(names().at(-1)).toBe("Onboarding emails");
    await expect(heading("Due")).toHaveAttribute("aria-sort", "ascending");
    await expect(today()).not.toBeInTheDocument();

    // What needs work first, then the other way round, then the days again.
    const status = canvas.getByRole("button", { name: "Status" });
    await userEvent.click(status);
    await waitFor(() => expect(names()[0]).toBe("Pricing page"));
    await userEvent.click(status);
    await waitFor(() => expect(names()[0]).toBe("Onboarding emails"));
    await userEvent.click(status);
    await waitFor(() => expect(today()).toBeInTheDocument());
    await expect(heading("Updated")).toHaveAttribute("aria-sort", "descending");

    // The days turn around with their jobs.
    await userEvent.click(canvas.getByRole("button", { name: "Updated" }));
    await waitFor(() => expect(names()[0]).toBe("Legal terms"));
    await expect(today()).toBeInTheDocument();
  },
};

export const Loading: Story = { args: { isLoading: true, jobs: [] } };

export const Empty: Story = { args: { jobs: [] } };

const DATA = {
  demo: { label: "Demo data", jobs: trackedJobs },
  worst: { label: "Worst case", jobs: worstCaseJobs },
  empty: { label: "Empty", jobs: [] },
  one: { label: "One", jobs: trackedJobs.slice(0, 1) },
  many: { label: "1,000 rows", jobs: manyJobs },
};

/** Names, languages and counts at their worst. Pick other data, and make the window narrow. */
export const WorstCase: Story = {
  args: { jobs: worstCaseJobs },
  render: function JobListWithData(args) {
    const [data, setData] = useState<keyof typeof DATA>("worst");
    return (
      <Rows spacing="2u">
        <SegmentedControl aria-label="Data" value={data} onValueChange={setData}>
          {(Object.keys(DATA) as (keyof typeof DATA)[]).map((key) => (
            <SegmentedControlItem key={key} value={key}>
              {DATA[key].label}
            </SegmentedControlItem>
          ))}
        </SegmentedControl>
        <JobList {...args} jobs={DATA[data].jobs} />
      </Rows>
    );
  },
};
