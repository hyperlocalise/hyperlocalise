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
import { expect, userEvent } from "storybook/test";

import { ToggleGroup, ToggleGroupItem } from "./toggle-group";

const meta = {
  title: "UI/Toggle Group",
  component: ToggleGroup,
} satisfies Meta<typeof ToggleGroup>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Overview: Story = {
  render: () => (
    <div className="flex flex-col gap-6 p-6">
      <ToggleGroup aria-label="Import as" size="sm" defaultValue={["approved"]}>
        <ToggleGroupItem value="approved">Approved</ToggleGroupItem>
        <ToggleGroupItem value="translated">Translated</ToggleGroupItem>
      </ToggleGroup>
      <ToggleGroup aria-label="Locales" multiple defaultValue={["fr", "de"]}>
        <ToggleGroupItem value="fr">French</ToggleGroupItem>
        <ToggleGroupItem value="de">German</ToggleGroupItem>
        <ToggleGroupItem value="ja">Japanese</ToggleGroupItem>
      </ToggleGroup>
      <ToggleGroup aria-label="Disabled" disabled defaultValue={["on"]}>
        <ToggleGroupItem value="on">On</ToggleGroupItem>
        <ToggleGroupItem value="off">Off</ToggleGroupItem>
      </ToggleGroup>
    </div>
  ),
  play: async ({ canvas }) => {
    const approved = canvas.getByRole("button", { name: "Approved" });
    const translated = canvas.getByRole("button", { name: "Translated" });
    await expect(approved).toHaveAttribute("aria-pressed", "true");

    await userEvent.click(translated);
    await expect(translated).toHaveAttribute("aria-pressed", "true");
    await expect(approved).toHaveAttribute("aria-pressed", "false");
  },
};
