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

import { DeleteMemoryDialog } from "./delete-memory-dialog";

const projects = (names: readonly string[]) => ({
  data: names.map((projectName) => ({ projectId: projectName, projectName })),
  isSuccess: true,
  isError: false,
  isFetching: false,
  refetch: fn(),
});

const meta = {
  title: "Packages/Memories/Editing memories/Delete dialog",
  component: DeleteMemoryDialog,
  args: {
    memory: { id: "11111111-1111-4111-8111-111111111111", name: "Product UI", entryCount: 3480 },
    onClose: fn(),
    projects: projects(["Product website", "Help Center"]),
    pending: false,
    error: null,
    exportLink: <a href="#export" />,
    onDelete: fn(),
  },
} satisfies Meta<typeof DeleteMemoryDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ args, userEvent }) => {
    await screen.findByText("Help Center");
    const confirm = screen.getByRole("button", { name: "Delete translation memory" });
    await expect(confirm).toBeDisabled();
    await userEvent.type(screen.getByRole("textbox"), "Product UI");
    await waitFor(() => expect(confirm).toBeEnabled());
    await userEvent.click(confirm);
    await expect(args.onDelete).toHaveBeenCalledWith(args.memory?.id);
  },
};

export const NoProjects: Story = { args: { projects: projects([]) } };

export const ManyProjects: Story = {
  args: { projects: projects(Array.from({ length: 40 }, (_, index) => `Website ${index + 1}`)) },
};

/** Nobody can delete it before they have seen which projects it affects. */
export const ProjectsFailed: Story = {
  args: {
    projects: {
      data: undefined,
      isSuccess: false,
      isError: true,
      isFetching: false,
      refetch: fn(),
    },
  },
};

export const NotDeleted: Story = { args: { error: "Someone is importing a file into it." } };
