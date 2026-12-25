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

import { ExperimentIssues } from "./experiment-issues";

const meta = {
  title: "Packages/Hyperlab/Running experiments/ExperimentIssues",
  component: ExperimentIssues,
  tags: ["autodocs"],
  args: {
    issues: [
      { code: "no_enabled_flag", blocking: true },
      {
        code: "flag_conflict",
        blocking: true,
        variantKey: "new-headline",
        flagKey: "checkout-headline",
        experimentId: "experiment-2",
        experimentName: "Spring sale",
      },
      {
        code: "pack_locale_limited",
        blocking: false,
        variantKey: "new-headline",
        distributionName: "Checkout trial strings",
        locales: ["ja-JP", "ko-KR"],
      },
    ],
    renderExperimentLink: (experimentId, name) => (
      <a href={`#${experimentId}`} className="underline underline-offset-4">
        {name}
      </a>
    ),
  },
} satisfies Meta<typeof ExperimentIssues>;

export default meta;
type Story = StoryObj<typeof meta>;

/** What stops the experiment comes first, then what only changes its results. */
export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("link", { name: "Spring sale" })).toBeInTheDocument();
  },
};

export const OnlyWarnings: Story = { args: { issues: meta.args.issues.slice(2) } };
