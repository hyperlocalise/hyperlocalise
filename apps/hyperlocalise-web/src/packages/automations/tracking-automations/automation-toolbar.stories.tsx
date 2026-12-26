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
import { expect } from "storybook/test";

import { Rows } from "@/components/ui/layout/rows";

import {
  AutomationActiveFilters,
  AutomationSearch,
  AutomationStatusFilter,
} from "./automation-toolbar";
import type { AutomationFilters } from "./tracked-automation";
import { storyProjectNames, trackedAutomations } from "./tracked-automations.fixture";

const meta = {
  title: "Packages/Automations/Tracking automations/Toolbar",
  component: AutomationSearch,
  tags: ["autodocs"],
  args: {
    automations: trackedAutomations,
    filters: { status: "all", type: "agent", projectId: "project-1", query: "" },
    onFiltersChange: () => {},
    projectNames: storyProjectNames,
    offersProject: true,
    offersType: true,
  },
} satisfies Meta<typeof AutomationSearch>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The search and the filter menu, the filters that are on, and a button for each status. */
export const Default: Story = {
  render: function Toolbar(args) {
    const [filters, setFilters] = useState<AutomationFilters>(args.filters);
    const toolbar = { ...args, filters, onFiltersChange: setFilters };
    return (
      <Rows spacing="2u">
        <AutomationSearch {...toolbar} />
        <AutomationStatusFilter {...toolbar} />
        <AutomationActiveFilters {...toolbar} />
      </Rows>
    );
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Paused 1" }));
    await expect(canvas.getByRole("button", { name: "Paused 1" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  },
};

/** One project's own list offers the search alone. */
export const InOneProject: Story = {
  args: { filters: { status: "all", type: "all", query: "" }, offersProject: false },
};
