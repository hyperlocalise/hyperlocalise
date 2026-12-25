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

import { DeleteGlossaryDialog } from "./delete-glossary-dialog";

const projects = (names: readonly string[]) => ({
  data: names.map((projectName) => ({ projectId: projectName, projectName })),
  isSuccess: true,
  isError: false,
  isFetching: false,
  refetch: fn(),
});

const meta = {
  title: "Packages/Glossaries/Editing glossaries/Delete dialog",
  component: DeleteGlossaryDialog,
  args: {
    open: true,
    onOpenChange: fn(),
    glossary: { name: "Product terminology", termCount: 240 },
    projects: projects(["Product website", "Help center"]),
    pending: false,
    onExport: fn(),
    onDelete: fn(),
  },
} satisfies Meta<typeof DeleteGlossaryDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ args, userEvent }) => {
    const confirm = await screen.findByRole("button", { name: "Delete glossary" });
    await waitFor(() => expect(confirm).toBeVisible());
    await expect(confirm).toBeDisabled();
    await userEvent.type(screen.getByRole("textbox"), "Product terminology");
    await waitFor(() => expect(confirm).toBeEnabled());
    await userEvent.click(confirm);
    await expect(args.onDelete).toHaveBeenCalledOnce();
  },
};

export const NoProjects: Story = { args: { projects: projects([]) } };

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
  play: async ({ userEvent }) => {
    await userEvent.type(await screen.findByRole("textbox"), "Product terminology");
    await expect(screen.getByRole("button", { name: "Delete glossary" })).toBeDisabled();
  },
};
