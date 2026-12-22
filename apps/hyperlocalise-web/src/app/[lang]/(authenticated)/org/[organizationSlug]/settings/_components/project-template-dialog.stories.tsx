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
import { expect, fn, screen, userEvent, waitFor, within } from "storybook/test";

import { ProjectTemplateDialog } from "./project-template-dialog";
import { createEmptyProjectTemplateForm } from "./project-template-form";

const meta = {
  title: "App/Settings/Project template dialog",
  component: ProjectTemplateDialog,
  args: {
    open: true,
    mode: "edit",
    initialValues: {
      ...createEmptyProjectTemplateForm(),
      name: "App UI strings",
      targetLocales: ["fr-FR", "de-DE"],
      memoryIds: ["tm_working", "tm_master"],
      memoryRoles: {
        tm_working: { role: "working", autoPromote: true },
        tm_master: { role: "master", autoPromote: true },
      },
    },
    teams: [{ id: "team_1", name: "Localization" }],
    memories: [
      { id: "tm_working", name: "Checkout working TM", canWrite: true },
      { id: "tm_master", name: "Brand master TM", canWrite: true },
      { id: "tm_crowdin", name: "Crowdin product TM", canWrite: false },
    ],
    glossaries: [],
    isSaving: false,
    onOpenChange: fn(),
    onSubmit: fn(),
  },
} satisfies Meta<typeof ProjectTemplateDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const MemoryRoles: Story = {
  play: async ({ args }) => {
    const dialog = await screen.findByRole("dialog");
    await waitFor(() =>
      expect(within(dialog).getByText("Promote when a task chain finishes")).toBeVisible(),
    );
    await userEvent.click(within(dialog).getByRole("checkbox", { name: "Crowdin product TM" }));
    await userEvent.click(within(dialog).getByRole("button", { name: /save/i }));
    await expect(args.onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({
        memoryIds: ["tm_working", "tm_master", "tm_crowdin"],
        memoryRoles: expect.objectContaining({
          tm_master: { role: "master", autoPromote: true },
          tm_crowdin: { role: "reference", autoPromote: true },
        }),
      }),
    );
  },
};
