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
import { expect, screen, userEvent, waitFor, within } from "storybook/test";

import { Button } from "@/components/ui/button";

import { RepositoryAutomationSettingsAction } from "./repository-automation-settings-action";

const meta = {
  title: "Packages/Integrations/Automating repositories/Automation button",
  component: RepositoryAutomationSettingsAction,
  args: {
    renderSettings: (onSaved) => (
      <Button type="button" onClick={onSaved}>
        Save settings
      </Button>
    ),
  },
  parameters: { layout: "padded" },
} satisfies Meta<typeof RepositoryAutomationSettingsAction>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Open: Story = {
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Automation" }));
    const panel = within(await screen.findByRole("dialog"));
    await waitFor(() => expect(panel.getByRole("button", { name: "Save settings" })).toBeVisible());
  },
};

export const ClosesAfterSaving: Story = {
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Automation" }));
    await userEvent.click(await screen.findByRole("button", { name: "Save settings" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await expect(canvas.getByText("Saved")).toBeInTheDocument();
  },
};
