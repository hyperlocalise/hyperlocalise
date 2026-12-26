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
import { useState } from "react";
import { expect, fn, screen, userEvent, waitFor } from "storybook/test";

import { Button } from "@/components/ui/button";

import { ana, frenchChoice, germanChoice, sampleReviewers } from "./sample.fixture";
import { StartSampleDialog } from "./start-sample-dialog";

const meta = {
  title: "Packages/QA/Checking samples/Start Sample Dialog",
  component: StartSampleDialog,
  tags: ["autodocs"],
  args: {
    open: false,
    onOpenChange: fn(),
    choices: [germanChoice],
    reviewers: sampleReviewers,
    translator: ana,
    onStart: fn(async () => {}),
  },
  render: function Render(args) {
    const [open, setOpen] = useState(false);
    return (
      <>
        <Button variant="outline" onClick={() => setOpen(true)}>
          Check a sample
        </Button>
        <StartSampleDialog {...args} open={open} onOpenChange={setOpen} />
      </>
    );
  },
} satisfies Meta<typeof StartSampleDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

const open = async () => {
  await userEvent.click(screen.getByRole("button", { name: "Check a sample" }));
  await screen.findByRole("dialog");
};

/** The person who translated isn't one of the reviewers. */
export const Default: Story = {
  play: async ({ args }) => {
    await open();
    await userEvent.click(screen.getByRole("button", { name: /Reviewer/ }));
    await userEvent.click(await screen.findByRole("option", { name: /Lena Vogt/ }));
    await userEvent.click(screen.getByRole("button", { name: /Create task/ }));
    await waitFor(() =>
      expect(args.onStart).toHaveBeenCalledWith({
        targetLocale: "de-DE",
        percent: 10,
        risky: true,
        reviewerUserId: "lena",
      }),
    );
  },
};

/** The task has two languages, and the second has no AI estimates. */
export const SeveralLanguages: Story = {
  args: { choices: [frenchChoice, germanChoice] },
  play: open,
};

/** A small sample says that its score is rough. */
export const FewWords: Story = {
  args: {
    choices: [{ ...germanChoice, sizes: [{ percent: 10, strings: 4, words: 38 }] }],
  },
  play: open,
};

/** Nobody but the translator works on this project. */
export const NobodyToAsk: Story = { args: { reviewers: [] }, play: open };
