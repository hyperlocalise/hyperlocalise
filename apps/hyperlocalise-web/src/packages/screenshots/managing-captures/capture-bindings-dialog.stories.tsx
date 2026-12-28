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
import { expect, fn, within } from "storybook/test";

import { CaptureBindingsDialog, StringSearch } from "./capture-bindings-dialog";
import { projectCaptureNodesFixture } from "./captures.fixture";

const meta = {
  title: "Packages/Screenshots/Managing captures/Capture Bindings Dialog",
  component: CaptureBindingsDialog,
  tags: ["autodocs"],
  args: {
    open: true,
    onOpenChange: fn(),
    name: "Checkout / Button",
    branchName: "main",
    nodes: projectCaptureNodesFixture,
    isLoading: false,
    isError: false,
    canChange: true,
    inherited: false,
    pendingNodeId: null,
    onBind: fn(),
    onSearchKeys: fn(async () => [
      { id: "k9", key: "promo.banner.title", sourceText: "Holiday sale" },
    ]),
  },
} satisfies Meta<typeof CaptureBindingsDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Which string each part of the capture shows. */
export const Default: Story = {};

/** While one binding is saved, every row waits, so replies cannot arrive out of order. */
export const SavingBinding: Story = {
  args: { pendingNodeId: "save" },
  play: async () => {
    const dialog = within(document.body);
    const binds = await dialog.findAllByRole("button", { name: "Bind" });
    await expect(binds.length).toBeGreaterThan(0);
    // The busy one keeps focus, so it is marked with aria-disabled only.
    for (const button of binds) {
      await expect(button.matches(":disabled, [aria-disabled=true]")).toBe(true);
    }
    await expect(dialog.getByRole("button", { name: "Remove" })).toBeDisabled();
  },
};

/** Finding a string by its key or text, as each part of the capture does. */
export const FindingAString: Story = {
  render: (args) => (
    <StringSearch
      initial=""
      disabled={false}
      onSearchKeys={args.onSearchKeys}
      onPick={() => undefined}
    />
  ),
};
