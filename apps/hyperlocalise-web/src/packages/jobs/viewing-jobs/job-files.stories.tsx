"use client";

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

import { JobUrgentField } from "@/packages/jobs/editing-jobs/job-urgent-field";

import { JobFiles, type JobFile } from "./job-files";

const files: JobFile[] = [
  { id: "1", path: "locales/en/checkout.json", branch: null, stringCount: 12, urgent: true },
  { id: "2", path: "locales/en/emails.json", branch: "spring-sale", stringCount: 1, urgent: false },
];
const setUrgent = fn();

const meta = {
  title: "Packages/Jobs/Viewing jobs/Job Files",
  component: JobFiles,
  tags: ["autodocs"],
  args: {
    files,
    showUrgent: true,
    renderLink: (file) => <a href={`#${file.id}`} />,
    renderUrgentField: (file) => (
      <JobUrgentField
        urgent={file.urgent}
        filePath={file.path}
        onUrgentChange={(urgent) => setUrgent(file.id, urgent)}
      />
    ),
  },
} satisfies Meta<typeof JobFiles>;

export default meta;
type Story = StoryObj<typeof meta>;

/** What a manager sees: each file can be marked as urgent. */
export const Default: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(
      canvas.getByRole("button", { name: "Mark as urgent: locales/en/emails.json" }),
    );
    await expect(setUrgent).toHaveBeenCalledWith("2", true);
  },
};

/** Other people only see which files are urgent. */
export const ReadOnly: Story = { args: { renderUrgentField: undefined } };

/** The reader can't open the strings, so the files are no links. */
export const NoLinks: Story = { args: { renderLink: undefined, renderUrgentField: undefined } };

/** A long list shows its first 50 files. */
export const Many: Story = {
  args: {
    renderUrgentField: undefined,
    files: Array.from({ length: 53 }, (_, index) => ({
      id: String(index),
      path: `locales/en/page-${index + 1}.json`,
      branch: null,
      stringCount: index + 1,
      urgent: false,
    })),
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Show all 53 files" }));
    await expect(canvas.getAllByRole("listitem")).toHaveLength(53);
  },
};
