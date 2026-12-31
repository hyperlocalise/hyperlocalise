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
import { fn } from "storybook/test";

import { ProjectFigures } from "./project-figures";
import { nativeProjectsFixture } from "./projects.fixture";

const meta = {
  title: "Packages/Projects/Tracking projects/Figures",
  component: ProjectFigures,
  args: { projects: nativeProjectsFixture, state: "ready", now: Date.now() },
} satisfies Meta<typeof ProjectFigures>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Loading: Story = { args: { state: "loading" } };

/** One source didn't answer, so no figure would be right. */
export const Failed: Story = { args: { state: "failed", onRetry: fn() } };
