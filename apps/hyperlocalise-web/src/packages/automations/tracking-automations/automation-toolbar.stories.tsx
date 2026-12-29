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

import { Button } from "@/components/ui/button";

import { AutomationToolbar } from "./automation-toolbar";
import type { AutomationFilters } from "./tracked-automation";
import { storyProjectNames, trackedAutomations } from "./tracked-automations.fixture";

const meta = {
  title: "Packages/Automations/Tracking automations/Toolbar",
  component: AutomationToolbar,
  tags: ["autodocs"],
  args: {
    title: "Automations",
    actions: (
      <Button type="button" size="sm">
        New automation
      </Button>
    ),
    automations: trackedAutomations,
    filters: { status: "all", type: "agent", projectId: "project-1", query: "" },
    onFiltersChange: () => {},
    projectNames: storyProjectNames,
    offersProject: true,
    offersType: true,
  },
} satisfies Meta<typeof AutomationToolbar>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A view for each status with its count, search, filters and the main button on one line. */
export const Default: Story = {
  render: function Toolbar(args) {
    const [filters, setFilters] = useState<AutomationFilters>(args.filters);
    return <AutomationToolbar {...args} filters={filters} onFiltersChange={setFilters} />;
  },
  play: async ({ canvas, userEvent }) => {
    const paused = canvas.getByRole("button", { name: "Paused 1" });
    await userEvent.click(paused);
    await expect(paused).toHaveAttribute("aria-pressed", "true");
  },
};

/** One project's own list has no filter by project. */
export const InOneProject: Story = {
  args: { filters: { status: "all", type: "all", query: "" }, offersProject: false },
};
