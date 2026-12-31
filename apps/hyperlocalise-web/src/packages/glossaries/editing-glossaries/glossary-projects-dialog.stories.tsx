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

import { GlossaryProjectsDialog } from "./glossary-projects-dialog";

const meta = {
  title: "Packages/Glossaries/Editing glossaries/Projects dialog",
  component: GlossaryProjectsDialog,
  parameters: { layout: "fullscreen", pageText: { disable: true } },
  args: {
    open: true,
    onOpenChange: fn(),
    glossaryId: "glossary-1",
    glossaryLocales: ["en-US", "fr-FR"],
    projects: [
      {
        projectId: "project-1",
        projectName: "Marketing site",
        targetLocales: ["fr-FR", "es-ES"],
        glossaries: [
          {
            glossaryId: "glossary-2",
            name: "Brand terms",
            icon: { type: "emoji", emoji: "🎨", color: "blush" },
          },
          { glossaryId: "glossary-1", name: "Product terminology" },
        ],
      },
    ],
    assignable: [
      { id: "project-1", name: "Marketing site" },
      { id: "project-2", name: "Help center" },
    ],
    onSave: fn(async () => {}),
  },
} satisfies Meta<typeof GlossaryProjectsDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ args, userEvent }) => {
    const dialog = within(await screen.findByRole("dialog", { name: "Manage projects" }));
    await userEvent.click(dialog.getByRole("button", { name: "Add Help center" }));
    await userEvent.click(dialog.getByRole("button", { name: "Save projects" }));
    await waitFor(() =>
      expect(args.onSave).toHaveBeenCalledWith({ attach: ["project-2"], detach: [], orders: [] }),
    );
    await waitFor(() => expect(args.onOpenChange).toHaveBeenCalledWith(false));
  },
};

/** The project's glossaries, each with its icon. The one that wins comes first. */
export const Order: Story = {
  play: async ({ userEvent }) => {
    await userEvent.click(await screen.findByRole("button", { name: /Priority 2 of 2$/ }));
    await expect(await screen.findByText("Brand terms")).toBeInTheDocument();
  },
};

export const NoProjects: Story = { args: { projects: [], assignable: [] } };

/** The reason shows in the dialog, and the changes stay. */
export const NotSaved: Story = {
  args: {
    onSave: fn(async () => {
      throw new Error("Help center is archived.");
    }),
  },
  play: async ({ userEvent }) => {
    const dialog = within(await screen.findByRole("dialog", { name: "Manage projects" }));
    await userEvent.click(dialog.getByRole("button", { name: "Add Help center" }));
    await userEvent.click(dialog.getByRole("button", { name: "Save projects" }));
    await expect(await dialog.findByText("Help center is archived.")).toBeInTheDocument();
    await expect(dialog.getByRole("button", { name: "Save projects" })).toBeEnabled();
  },
};
