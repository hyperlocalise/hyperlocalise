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
import { DownloadSimpleIcon } from "@phosphor-icons/react";
import { expect, fn, screen, userEvent, waitFor } from "storybook/test";

import { ContentEditorChooseIngestDialog } from "./choose-ingest-dialog";

const meta = {
  title: "Packages/Content editor/Ingesting from tools",
  component: ContentEditorChooseIngestDialog,
  args: {
    open: true,
    onOpenChange: fn(),
    automations: [
      { automationId: "automation_1", name: "Marketing emails", runInProgress: false },
      { automationId: "automation_2", name: "Product emails", runInProgress: false },
      { automationId: "automation_3", name: "Help center", runInProgress: true },
    ],
    icon: <DownloadSimpleIcon aria-hidden />,
    chosenId: "automation_2",
    onChoose: fn(),
    pending: false,
    failure: null,
    onIngest: fn(),
  },
} satisfies Meta<typeof ContentEditorChooseIngestDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ args }) => {
    const first = await screen.findByRole("radio", { name: /Marketing emails/ });
    await waitFor(() => expect(first).toBeVisible());
    await userEvent.click(first);
    await expect(args.onChoose).toHaveBeenCalledWith("automation_1");
  },
};

/** Ingest stays off until people choose. */
export const NothingChosen: Story = { args: { chosenId: null } };
