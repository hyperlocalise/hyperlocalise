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
import { expect, fn, screen } from "storybook/test";

import { CreateMemoryDialog } from "./create-memory-dialog";

const meta = {
  title: "Packages/Memories/Browsing memories/Create dialog",
  component: CreateMemoryDialog,
  args: {
    open: true,
    onClose: fn(),
    projects: [
      { id: "project-1", name: "Lifecycle emails" },
      { id: "project-2", name: "Product website" },
    ],
    projectsLoading: false,
    onCreate: fn(async () => {}),
    onImportFile: fn(),
  },
} satisfies Meta<typeof CreateMemoryDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const FilledIn: Story = {
  play: async ({ userEvent }) => {
    const field = (name: RegExp) => screen.findByRole("button", { name });
    await userEvent.type(await screen.findByRole("textbox", { name: "Name" }), "Onboarding emails");
    await userEvent.click(await field(/^Source language:/));
    await userEvent.click(await screen.findByRole("option", { name: /en-US$/ }));
    await userEvent.click(await field(/^Target languages:/));
    for (const locale of [/fr-FR$/, /de-DE$/, /ja-JP$/]) {
      await userEvent.click(await screen.findByRole("option", { name: locale }));
    }
    await userEvent.keyboard("{Escape}");
    await userEvent.click(await field(/^Use in projects:/));
    await userEvent.click(await screen.findByRole("option", { name: /Lifecycle emails/ }));
    await userEvent.keyboard("{Escape}");
    await expect(await field(/^Use in projects:/)).toHaveAccessibleName(
      "Use in projects: Lifecycle emails",
    );
  },
};

export const MissingFields: Story = {
  play: async ({ userEvent }) => {
    await userEvent.click(await screen.findByRole("button", { name: "Create translation memory" }));
    await screen.findByText("Choose a source language.");
  },
};

export const NotCreated: Story = {
  args: {
    onCreate: fn(async () => {
      throw new Error("A memory with this name already exists.");
    }),
  },
  play: async (context) => {
    await FilledIn.play?.(context);
    await context.userEvent.click(
      await screen.findByRole("button", { name: "Create translation memory" }),
    );
    await screen.findByText("A memory with this name already exists.");
  },
};

export const ProjectsFailed: Story = {
  args: { projects: [], onRetryProjects: fn() },
};
