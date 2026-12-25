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

import { renderStoryAutomationLink } from "@/packages/automations/tracking-automations/tracked-automations.fixture";

import { AutomationTemplates } from "./automation-templates";
import { automationTemplates } from "./automation-templates.fixture";

const meta = {
  title: "Packages/Automations/Starting automations/Templates",
  component: AutomationTemplates,
  tags: ["autodocs"],
  args: {
    templates: automationTemplates,
    renderLink: renderStoryAutomationLink,
    workflows: {
      templateIds: ["mtpe-on-upload", "tep-on-upload"],
      recommendedId: "mtpe-on-upload",
      access: "available",
      upgradeButton: null,
      creatingTemplateId: null,
      disabled: false,
      onCreate: () => {},
    },
  },
} satisfies Meta<typeof AutomationTemplates>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Opens on the workflows, with the agent templates by category beside them. */
export const Default: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("tab", { name: "Release Readiness" }));
    await expect(await canvas.findByText("Coming soon")).toBeInTheDocument();
  },
};

/** Where workflows aren't offered, such as on a project's page. */
export const AgentsOnly: Story = { args: { workflows: undefined } };
