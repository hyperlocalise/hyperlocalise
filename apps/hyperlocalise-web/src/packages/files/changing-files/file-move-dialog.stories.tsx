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
import { expect, fn, screen, userEvent, within } from "storybook/test";

import { FailureNotice } from "@/components/ui/failure-notice";

import { FileMoveDialog } from "./file-move-dialog";

const meta = {
  title: "Packages/Files/Changing files/Move File",
  component: FileMoveDialog,
  parameters: { layout: "fullscreen" },
  args: {
    open: true,
    onOpenChange: fn(),
    sourcePath: "apps/web/locales/checkout.json",
    filename: "checkout.json",
    otherPaths: ["apps/mobile/en.json", "emails/welcome.html", "help/getting-started/intro.md"],
    onMove: fn(),
  },
} satisfies Meta<typeof FileMoveDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const ToAnotherFolder: Story = {
  play: async ({ args }) => {
    const save = await screen.findByRole("button", { name: "Save path" });
    await expect(save).toBeDisabled();
    await userEvent.click(screen.getByRole("button", { name: /^Folder:/ }));
    await expect(
      within(await screen.findByRole("option", { name: /apps\/web\/locales/ })).getByText(
        "Current folder",
      ),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole("option", { name: /emails/ }));
    await expect(screen.getByRole("textbox", { name: "New path" })).toHaveValue(
      "emails/checkout.json",
    );
    await userEvent.click(save);
    await expect(args.onMove).toHaveBeenCalledWith("emails/checkout.json");
  },
};

/** Typing a folder that no file is in yet makes it. */
export const ToANewFolder: Story = {
  play: async ({ args }) => {
    const path = await screen.findByRole("textbox", { name: "New path" });
    await userEvent.clear(path);
    await userEvent.type(path, "archive/2026/checkout.json");
    await expect(screen.getByRole("button", { name: /^Folder:/ })).toHaveTextContent(
      "archive/2026",
    );
    await expect(screen.getByText(/This folder is new/)).toBeVisible();
    await userEvent.keyboard("{Enter}");
    await expect(args.onMove).toHaveBeenCalledWith("archive/2026/checkout.json");
  },
};

export const AtTheTop: Story = { args: { sourcePath: "checkout.json" } };

export const NotMoved: Story = {
  args: {
    failure: (
      <FailureNotice
        title="Couldn't move checkout.json"
        reason="Another file is already at that path."
      />
    ),
  },
};

export const LongPaths: Story = {
  args: {
    sourcePath:
      "applications/customer-portal/regulatory/medical-devices/instructions-for-use/internal/locales/en-US.json",
    filename: "en-US.json",
    otherPaths: Array.from(
      { length: 60 },
      (_, index) => `applications/customer-portal/regulatory/section-${index}/locales/en.json`,
    ),
  },
};
