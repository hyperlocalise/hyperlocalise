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

import { FailureNotice } from "@/components/ui/failure-notice";

import { DictionaryDeleteDialog } from "./dictionary-delete-dialog";

const meta = {
  title: "Packages/Dictionaries/Editing dictionaries/Delete dialog",
  component: DictionaryDeleteDialog,
  args: {
    open: true,
    onOpenChange: fn(),
    dictionaryName: "Product vocabulary",
    wordCount: 18,
    status: "active",
    projects: ["Product website", "Web app"],
    archiving: false,
    deleting: false,
    onArchive: fn(),
    onDelete: fn(),
  },
} satisfies Meta<typeof DictionaryDeleteDialog>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Assigned: Story = {
  play: async () => {
    const dialog = within(await screen.findByRole("alertdialog"));
    await waitFor(() =>
      expect(dialog.getByRole("button", { name: "Archive instead" })).toBeVisible(),
    );
    await waitFor(() =>
      expect(dialog.getByText(/again in Product website and Web app/)).toBeVisible(),
    );
  },
};

/** Three projects are named and the rest are counted. */
export const ManyProjects: Story = {
  args: { projects: ["Product website", "Web app", "Help center", "Emails", "Mobile app"] },
  play: async () => {
    const dialog = within(await screen.findByRole("alertdialog"));
    await waitFor(() => expect(dialog.getByText(/Help center, and 2 more projects/)).toBeVisible());
  },
};

export const Unassigned: Story = { args: { projects: [] } };

export const ProjectsUnavailable: Story = { args: { projects: "failed" } };

/** It is off already, so there is nothing to archive and spellcheck does not change. */
export const Archived: Story = {
  args: { status: "archived" },
  play: async () => {
    const dialog = within(await screen.findByRole("alertdialog"));
    await expect(dialog.queryByRole("button", { name: "Archive instead" })).toBeNull();
  },
};

export const NotDeleted: Story = {
  args: {
    failure: (
      <FailureNotice
        title="Couldn't delete the dictionary"
        reason="Only workspace admins can delete a dictionary that projects use."
      />
    ),
  },
};
