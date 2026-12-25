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

import { Button } from "@/components/ui/button";

import { WorkflowTemplateCards } from "./workflow-template-cards";

const meta = {
  title: "Packages/Automations/Starting automations/Workflow templates",
  component: WorkflowTemplateCards,
  tags: ["autodocs"],
  args: {
    templateIds: ["mtpe-on-upload", "tep-on-upload", "ai-translate-qa-gate", "translate-in-tms"],
    recommendedId: "mtpe-on-upload",
    access: "available",
    upgradeButton: <Button>Upgrade plan</Button>,
    creatingTemplateId: null,
    disabled: false,
    onCreate: () => {},
  },
} satisfies Meta<typeof WorkflowTemplateCards>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A card creates the workflow and opens it on the canvas. */
export const Default: Story = {};

export const Creating: Story = {
  args: { creatingTemplateId: "mtpe-on-upload", disabled: true },
};

/** On a plan without workflows, the cards stay visible and say why they can't be used. */
export const NeedsUpgrade: Story = { args: { access: "upgrade" } };
