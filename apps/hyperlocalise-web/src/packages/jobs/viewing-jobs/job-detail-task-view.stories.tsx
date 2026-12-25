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
import { TagIcon } from "@phosphor-icons/react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect } from "storybook/test";

import { Text } from "@/components/ui/typography";

import { JobDetailTaskView } from "./job-detail-task-view";

const meta = {
  title: "Packages/Jobs/Viewing jobs/Job Detail Task View",
  component: JobDetailTaskView,
  tags: ["autodocs"],
  parameters: { layout: "fullscreen" },
  args: {
    isLoading: false,
    jobId: "job-101",
    title: "Translate the checkout",
    properties: [{ id: "kind", icon: TagIcon, label: "Kind", value: "Translation" }],
    description: "Keep the button labels under 20 characters.",
    renderDescriptionField: ({ description }) => <Text>{description}</Text>,
    renderExtraMain: () => <Text>The activity goes here.</Text>,
  },
} satisfies Meta<typeof JobDetailTaskView>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Without files, comments or a report there are no tabs. */
export const Default: Story = {};

/** Each tab renders its part only while it is open. */
export const Tabs: Story = {
  args: {
    renderFilesSection: () => <Text>checkout.json</Text>,
    renderCommentsSection: () => <Text>No comments yet</Text>,
    renderReportSection: () => <Text>340 strings translated</Text>,
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("tab", { name: "Files" }));
    await expect(await canvas.findByText("checkout.json")).toBeInTheDocument();
  },
};
