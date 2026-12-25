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
import { Text } from "@/components/ui/typography";

import { AutomationsEmptyState } from "./automations-empty-state";

const meta = {
  title: "Packages/Automations/Tracking automations/Empty state",
  component: AutomationsEmptyState,
  tags: ["autodocs"],
  args: { browseLink: <Button variant="outline">Browse templates</Button> },
} satisfies Meta<typeof AutomationsEmptyState>;

export default meta;
type Story = StoryObj<typeof meta>;

/** What an automation is, before there is one. */
export const Default: Story = {};

/** With the box where people describe their first automation. */
export const WithAssistant: Story = {
  args: { assistantPrompt: <Text>The app puts its assistant here.</Text> },
};
