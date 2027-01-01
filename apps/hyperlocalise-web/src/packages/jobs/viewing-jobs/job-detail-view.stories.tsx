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
import { HereToo } from "@/components/ui/here-too";
import { CalendarBlankIcon, FileIcon, TagIcon } from "@phosphor-icons/react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect } from "storybook/test";

import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/typography";

import { JobDetailView } from "./job-detail-view";

const meta = {
  title: "Packages/Jobs/Viewing jobs/Job Detail View",
  component: JobDetailView,
  tags: ["autodocs"],
  parameters: { layout: "fullscreen" },
  args: {
    isLoading: false,
    jobId: "job-101",
    title: "Translate the checkout",
    metrics: [
      { id: "files", icon: FileIcon, label: "checkout.json" },
      { id: "updated", icon: CalendarBlankIcon, label: "Updated Jun 15" },
    ],
    properties: [
      { id: "kind", icon: TagIcon, label: "Kind", value: "Translation" },
      { id: "due", icon: CalendarBlankIcon, label: "Due date", value: "Jun 20, 2026" },
    ],
    headerActions: <Button size="sm">Open editor</Button>,
    renderMain: () => <Text>The work itself goes here.</Text>,
  },
} satisfies Meta<typeof JobDetailView>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The title and buttons, the work, and the details beside it. */
export const Default: Story = {};

/** A colleague has the job open at the same time. */
export const SomeoneElseHere: Story = {
  args: { people: <HereToo people={[{ userId: "user_mia", name: "Mia Chen" }]} /> },
};

/** Details that few people need stay behind "Show more". */
export const MoreDetails: Story = {
  args: { secondaryProperties: [{ icon: TagIcon, label: "Job ID", value: "job-101" }] },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: /show/i }));
    await expect(await canvas.findByText("Job ID")).toBeInTheDocument();
  },
};

/** The job could not be loaded. */
export const Failed: Story = {
  args: { error: new Error("This job was deleted."), headerActions: null, metrics: [] },
};
