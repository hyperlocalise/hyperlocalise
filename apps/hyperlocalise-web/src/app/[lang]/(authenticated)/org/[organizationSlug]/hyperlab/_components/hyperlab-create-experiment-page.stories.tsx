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

import { hyperlabOrganizationSlug } from "@/packages/hyperlab/showing-pages/hyperlab.fixture";
import { HyperlabCreateExperimentPage } from "./hyperlab-create-experiment-page";
import { hyperlabPopulatedMswHandlers } from "./hyperlab-msw-handlers";

const meta = {
  title: "App/Hyperlab/Create Experiment",
  component: HyperlabCreateExperimentPage,
  parameters: {
    layout: "fullscreen",
    nextjs: {
      appDirectory: true,
      navigation: { pathname: `/org/${hyperlabOrganizationSlug}/hyperlab/experiments/new` },
    },
    msw: { handlers: hyperlabPopulatedMswHandlers },
  },
  args: { organizationSlug: hyperlabOrganizationSlug },
} satisfies Meta<typeof HyperlabCreateExperimentPage>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("textbox", { name: "Name" })).toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: "Save draft" })).toBeEnabled();
  },
};
