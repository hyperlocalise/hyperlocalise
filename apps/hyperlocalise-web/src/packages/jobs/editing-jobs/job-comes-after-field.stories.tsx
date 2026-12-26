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
import { expect, fn, screen } from "storybook/test";

import { JobComesAfterField } from "./job-comes-after-field";

const meta = {
  title: "Packages/Jobs/Editing jobs/Job Comes After Field",
  component: JobComesAfterField,
  tags: ["autodocs"],
  args: {
    earlierTask: { id: "job-101", title: "Translate the checkout" },
    waiting: true,
    renderLink: ({ className, children }) => (
      <a href="/jobs/job-101" className={className}>
        {children}
      </a>
    ),
  },
} satisfies Meta<typeof JobComesAfterField>;

export default meta;
type Story = StoryObj<typeof meta>;

/** This task waits for the earlier one. */
export const Default: Story = {};

/** A manager picks another open task, or none. */
export const Picking: Story = {
  args: {
    waiting: false,
    picker: {
      options: [
        { id: "job-101", title: "Translate the checkout", targetLocales: ["fr-FR", "de-DE"] },
        { id: "job-102", title: "Translate the emails", targetLocales: ["fr-FR"] },
      ],
      isLoading: false,
      onOpenChange: fn(),
      onChange: fn(),
    },
  },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button"));
    await userEvent.click(await screen.findByRole("option", { name: /Translate the emails/ }));
    await expect(args.picker?.onChange).toHaveBeenCalledWith("job-102");
  },
};

/** The task comes after no other. */
export const None: Story = { args: { earlierTask: null, waiting: false } };
