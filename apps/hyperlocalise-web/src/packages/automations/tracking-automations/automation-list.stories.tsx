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
import { expect } from "storybook/test";

import { AutomationList } from "./automation-list";
import {
  renderStoryAutomationLink,
  storyNow,
  storyProjectNames,
  trackedAutomations,
} from "./tracked-automations.fixture";

const meta = {
  title: "Packages/Automations/Tracking automations/Automation list",
  component: AutomationList,
  tags: ["autodocs"],
  args: {
    automations: trackedAutomations,
    projectNames: storyProjectNames,
    showProject: true,
    isLoading: false,
    renderLink: renderStoryAutomationLink,
    now: storyNow,
  },
} satisfies Meta<typeof AutomationList>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Agents and workflows together, for the whole workspace. */
export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("img", { name: "Unknown project" })).toBeInTheDocument();
    await expect(canvas.getByRole("img", { name: "Open to see runs" })).toBeInTheDocument();
  },
};

/** One project's own list has no Project column. */
export const InOneProject: Story = {
  args: {
    automations: trackedAutomations.filter(({ projectId }) => projectId === "project-1"),
    showProject: false,
  },
};

export const Loading: Story = { args: { automations: [], isLoading: true } };

export const LoadError: Story = {
  args: { automations: [], error: new Error("The automations API returned a 500.") },
};

/** Nothing matches the filters. */
export const NoMatches: Story = {
  args: { automations: [], nothingFound: { query: "weekly", onClearSearch: () => {} } },
};
