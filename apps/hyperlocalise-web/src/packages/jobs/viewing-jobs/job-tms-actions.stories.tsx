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
import { expect, fn } from "storybook/test";

import { Row } from "@/components/ui/layout/row";

import { JobTmsActions } from "./job-tms-actions";

const meta = {
  title: "Packages/Jobs/Viewing jobs/Job Tms Actions",
  component: JobTmsActions,
  tags: ["autodocs"],
  args: {
    external: { url: "https://crowdin.example/jobs/1284", providerName: "Crowdin" },
    editorLink: <a href="#editor" />,
    onRefresh: fn(),
    onDelete: fn(),
  },
  decorators: [
    (Story) => (
      <Row spacing="1u">
        <Story />
      </Row>
    ),
  ],
} satisfies Meta<typeof JobTmsActions>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await expect(canvas.getByRole("link", { name: "Open in Crowdin" })).toBeInTheDocument();
    await userEvent.click(canvas.getByRole("button", { name: "Refresh" }));
    await expect(args.onRefresh).toHaveBeenCalled();
  },
};

/** Someone who may not delete it. */
export const ReadOnly: Story = { args: { onDelete: undefined } };

export const Refreshing: Story = { args: { isRefreshing: true } };

export const Deleting: Story = { args: { isDeleting: true } };
