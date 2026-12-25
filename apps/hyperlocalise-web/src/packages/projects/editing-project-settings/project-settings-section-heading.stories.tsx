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

import { GearIcon } from "@phosphor-icons/react";

import { Badge } from "@/components/ui/badge";

import { ProjectSettingsSectionHeading } from "./project-settings-section-heading";

const meta = {
  title: "Packages/Projects/Editing project settings/Section heading",
  component: ProjectSettingsSectionHeading,
  args: {
    icon: GearIcon,
    tone: "dew",
    title: "General",
    description: "The project's name, identifier and what it is about.",
  },
} satisfies Meta<typeof ProjectSettingsSectionHeading>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const WithActions: Story = { args: { actions: <Badge variant="outline">Read only</Badge> } };
