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
import { expect, fn, userEvent, within } from "storybook/test";

import {
  ana,
  checkingSample,
  failedSample,
  frenchChoice,
  germanChoice,
  passedSample,
  sampleReviewers,
  waitingSample,
} from "./sample.fixture";
import { SampleCard } from "./sample-card";

const meta = {
  title: "Packages/QA/Checking samples/Sample Card",
  component: SampleCard,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
  args: {
    samples: [failedSample],
    canManage: true,
    choices: [],
    reviewers: sampleReviewers,
    translator: ana,
    renderLink: () => <a href="#sample" />,
    onStart: fn(async () => {}),
    onAct: fn(async () => {}),
  },
} satisfies Meta<typeof SampleCard>;

export default meta;
type Story = StoryObj<typeof meta>;

/** It failed. Sending it back is the first choice, and each button has a line that explains it. */
export const Default: Story = {
  play: async ({ args, canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole("button", { name: "Send back" }));
    await expect(args.onAct).toHaveBeenCalledWith(failedSample, "sent_back");
  },
};

/** Before any check. */
export const Offer: Story = { args: { samples: [], choices: [germanChoice] } };

/** The reviewer hasn't started. */
export const NotStarted: Story = { args: { samples: [waitingSample] } };

/** No score before the end, because it would jump with every answer. */
export const BeingChecked: Story = { args: { samples: [checkingSample] } };

/** Nothing has to be done. A larger sample is still possible. */
export const Passed: Story = { args: { samples: [passedSample] } };

/** The reviewer stopped as soon as it couldn't pass any more. */
export const StoppedEarly: Story = {
  args: {
    samples: [
      {
        ...failedSample,
        stoppedEarly: true,
        checkedStrings: 22,
        riskyChecked: 0,
        riskyErrors: {},
        errors: { critical: 1 },
        score: 97.7,
        stringsLeft: 668,
        more: null,
      },
    ],
  },
};

/** What the manager did about it. */
export const SentBack: Story = { args: { samples: [{ ...failedSample, outcome: "sent_back" }] } };

/** The reviewer goes through every other string. */
export const RestReviewed: Story = { args: { samples: [{ ...failedSample, outcome: "rest" }] } };

/** AI translated it, so there is nobody to send it back to. */
export const NobodyToSendBackTo: Story = {
  args: { samples: [{ ...failedSample, translator: null, canSendBack: false }], translator: null },
};

/** The reviewer's own task, before they finish. */
export const OwnPage: Story = { args: { samples: [waitingSample], isOwnPage: true } };

/** The reviewer left the workspace. A manager can give the check to someone else. */
export const NoReviewer: Story = { args: { samples: [{ ...checkingSample, reviewer: null }] } };

/** A task in several languages has one sample for each. */
export const SeveralLanguages: Story = {
  args: {
    samples: [failedSample, { ...passedSample, id: "sample_2", targetLocale: "nl-NL" }],
    choices: [frenchChoice],
  },
};

/** People who don't manage the job read the result, without the choices. */
export const ReadOnly: Story = { args: { canManage: false } };

/** The buttons stay when it didn't work, with the reason under them. */
export const ActionFailed: Story = {
  args: {
    onAct: fn(async () => {
      throw new Error("A later step of this job is already finished.");
    }),
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Send back" }));
    await expect(await canvas.findByText("Couldn't send the task back")).toBeVisible();
  },
};
