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

import { renderStoryAutomationLink } from "@/packages/automations/tracking-automations/tracked-automations.fixture";

import { AutomationTemplateCard } from "./automation-template-card";
import { automationTemplates } from "./automation-templates.fixture";

const meta = {
  title: "Packages/Automations/Starting automations/Template card",
  component: AutomationTemplateCard,
  tags: ["autodocs"],
  args: { template: automationTemplates[0]!, renderLink: renderStoryAutomationLink },
} satisfies Meta<typeof AutomationTemplateCard>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** A template that can't be used yet isn't a link. */
export const ComingSoon: Story = { args: { template: automationTemplates[2]! } };
