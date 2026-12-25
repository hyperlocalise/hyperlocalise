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
import { expect, screen, userEvent } from "storybook/test";

import { FailureNotice } from "@/components/ui/failure-notice";

import type { ProjectListRow } from "./project-list";
import { SaveAsTemplateDialog } from "./save-as-template-dialog";

const meta = {
  title: "App/Projects/Save as template dialog",
  component: SaveAsTemplateDialog,
  args: {
    project: {
      id: "project_1",
      name: "Northwind storefront, help center and transactional emails",
    } as ProjectListRow,
    isSaving: false,
    onOpenChange: () => undefined,
    onSave: () => undefined,
  },
} satisfies Meta<typeof SaveAsTemplateDialog>;

export default meta;

type Story = StoryObj<typeof meta>;

export const NameTaken: Story = {
  args: {
    failure: (
      <FailureNotice
        title="Couldn't save the template"
        reason="Another template already has this name."
      />
    ),
  },
};

export const NameMissing: Story = {
  play: async () => {
    await userEvent.clear(await screen.findByRole("textbox", { name: "Template name" }));
    await userEvent.click(screen.getByRole("button", { name: "Save template" }));
    await expect(screen.getByText("Enter a template name.")).toBeInTheDocument();
  },
};
