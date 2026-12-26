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
import { expect, fn, screen, waitFor, within } from "storybook/test";

import { JobReferenceFiles, type JobReferenceFile } from "./job-reference-files";

const brief: JobReferenceFile = {
  id: "file_1",
  filename: "brief.pdf",
  byteSize: 482_000,
  addedBy: { userId: "u1", name: "Mia Tran", avatarUrl: null },
  canRemove: true,
};
const layout: JobReferenceFile = {
  id: "file_2",
  filename: "checkout-layout.png",
  byteSize: 1_204_000,
  addedBy: null,
  canRemove: false,
};

const meta = {
  title: "Packages/Jobs/Attaching files/Job Reference Files",
  component: JobReferenceFiles,
  tags: ["autodocs"],
  args: {
    files: [brief, layout],
    canAdd: true,
    adding: null,
    onAdd: fn(async (files: File[]) => ({
      succeeded: files,
      failed: [],
      skipped: [],
      firstError: null,
    })),
    onDownload: fn(async () => {}),
    onRemove: fn(async () => {}),
  },
} satisfies Meta<typeof JobReferenceFiles>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Two files. Removing one asks first. */
export const Default: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Download brief.pdf" }));
    await expect(args.onDownload).toHaveBeenCalledWith(brief);
    await userEvent.click(canvas.getByRole("button", { name: /Remove brief\.pdf/ }));
    await userEvent.click(await screen.findByRole("button", { name: "Remove file" }));
    await expect(args.onRemove).toHaveBeenCalledWith(brief);
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
  },
};

/** Only the button is there until the job has a file. */
export const Empty: Story = { args: { files: [] } };

/** What a vendor sees: files to download and nothing to change. */
export const ReadOnly: Story = {
  args: { files: [{ ...brief, canRemove: false }, layout], canAdd: false },
};

const picked = (name: string, kilobytes: number) => new File(["x".repeat(kilobytes * 1024)], name);

/** Each file shows how far it is. They stay until the list below has them. */
export const Adding: Story = {
  args: {
    adding: {
      files: [
        { file: picked("glossary.xlsx", 80), progress: { state: "done" } },
        { file: picked("home-page.png", 400), progress: { state: "sending", sent: 0.62 } },
        { file: picked("tone-of-voice.pdf", 900), progress: { state: "waiting" } },
      ],
      progress: { completed: 1, failed: 0, total: 3 },
      isStopping: false,
      onStop: fn(),
    },
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("248 KB of 400 KB \u00b7 62%")).toBeVisible();
  },
};

export const DownloadFailed: Story = {
  args: {
    onDownload: fn(async () => {
      throw new Error("Download failed with status 500");
    }),
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Download brief.pdf" }));
    await expect(await canvas.findByRole("alert")).toHaveTextContent(
      "Couldn't download brief.pdf. Try again.",
    );
  },
};

/** The question stays open and says why. */
export const RemoveFailed: Story = {
  args: {
    onRemove: fn(async () => {
      throw new Error("The server is busy.");
    }),
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: /Remove brief\.pdf/ }));
    await userEvent.click(await screen.findByRole("button", { name: "Remove file" }));
    const dialog = await screen.findByRole("alertdialog");
    await expect(await within(dialog).findByRole("alert")).toHaveTextContent("The server is busy.");
  },
};
