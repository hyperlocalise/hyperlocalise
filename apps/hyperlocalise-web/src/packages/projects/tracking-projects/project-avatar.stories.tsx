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
import { PlugIcon } from "@phosphor-icons/react";

import { ProjectAvatar } from "./project-avatar";
import { createProjectListRow } from "./projects.fixture";

const meta = {
  title: "Packages/Projects/Tracking projects/Project avatar",
  component: ProjectAvatar,
  args: { project: createProjectListRow() },
} satisfies Meta<typeof ProjectAvatar>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const ChosenIcon: Story = {
  args: {
    project: createProjectListRow({ icon: { type: "emoji", emoji: "🌸", color: "blush" } }),
  },
};

/** The logo of the TMS sits on its corner. */
export const FromTms: Story = { args: { providerMark: <PlugIcon className="size-4" /> } };

export const Compact: Story = { args: { compact: true } };
