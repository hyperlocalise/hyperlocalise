"use client";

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
import { expect, fn, userEvent, waitFor, within } from "storybook/test";

import { ContentEditorQaSaveOverrideDialog } from "./content-editor-qa-save-override-dialog";

const meta = {
  title: "CAT/QA Save Override Dialog",
  component: ContentEditorQaSaveOverrideDialog,
  parameters: { layout: "fullscreen" },
  args: {
    open: true,
    onSettle: fn(),
    checks: [
      {
        id: "qa-placeholder",
        label: "Placeholders",
        status: "fail",
        message:
          "{customerLoyaltyProgrammeMembershipNumber} is in the source and missing in the translation.",
        category: "qa",
      },
      {
        id: "qa-length",
        label: "Length limit",
        status: "fail",
        message: "48 of 30 characters.",
        category: "qa",
      },
    ],
  },
} satisfies Meta<typeof ContentEditorQaSaveOverrideDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ args }) => {
    const dialog = within(await within(document.body).findByRole("alertdialog"));
    await waitFor(() => expect(dialog.getByText("Length limit")).toBeVisible());
    await userEvent.click(dialog.getByRole("button", { name: "Save anyway" }));
    await expect(args.onSettle).toHaveBeenCalledWith(true);
  },
};
