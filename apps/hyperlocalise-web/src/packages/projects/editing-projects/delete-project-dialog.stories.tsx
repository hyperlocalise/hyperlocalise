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
import { expect, fn, screen, waitFor } from "storybook/test";

import { FailureNotice } from "@/components/ui/failure-notice";

import { DeleteProjectDialog } from "./delete-project-dialog";

const meta = {
  title: "Packages/Projects/Editing projects/Delete project dialog",
  component: DeleteProjectDialog,
  args: {
    project: { id: "project_1", name: "Product website" },
    isDeleting: false,
    onOpenChange: fn(),
    onDelete: fn(),
  },
} satisfies Meta<typeof DeleteProjectDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ args, userEvent }) => {
    const confirm = await screen.findByRole("button", { name: "Delete project" });
    await waitFor(() => expect(confirm).toBeVisible());
    await expect(confirm).toBeDisabled();
    await userEvent.type(screen.getByRole("textbox"), "Product website");
    await waitFor(() => expect(confirm).toBeEnabled());
    await userEvent.click(confirm);
    await expect(args.onDelete).toHaveBeenCalledWith({
      projectId: "project_1",
      confirmName: "Product website",
    });
  },
};

export const NotDeleted: Story = {
  args: {
    failure: (
      <FailureNotice
        title="Couldn't delete the project"
        reason="Its glossary Brand terms needs at least one project. Delete that glossary first."
      />
    ),
  },
};
