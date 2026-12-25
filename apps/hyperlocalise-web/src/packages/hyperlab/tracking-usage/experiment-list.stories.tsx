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

import { hyperlabAudienceUsage } from "@/packages/hyperlab/showing-pages/hyperlab.fixture";
import { renderNamedLink } from "@/packages/hyperlab/showing-pages/loaded.fixture";

import { ExperimentList, ExperimentProjects } from "./experiment-list";

const meta = {
  title: "Packages/Hyperlab/Tracking usage/ExperimentList",
  component: ExperimentList,
  tags: ["autodocs"],
  args: { experiments: hyperlabAudienceUsage.experiments, renderExperimentLink: renderNamedLink },
} satisfies Meta<typeof ExperimentList>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("link", { name: "Japan checkout headline" })).toBeInTheDocument();
  },
};

/** Only the projects. Those this person can't open are counted, not named. */
export const Projects: Story = {
  render: ({ experiments }) => (
    <>
      {experiments.map((experiment) => (
        <ExperimentProjects
          key={experiment.id}
          experiment={{ ...experiment, hiddenProjectCount: 2 }}
        />
      ))}
    </>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByText(/Store/)).toBeInTheDocument();
  },
};
