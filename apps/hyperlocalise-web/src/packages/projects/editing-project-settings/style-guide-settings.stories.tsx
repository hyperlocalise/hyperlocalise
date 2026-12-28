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
import { expect, fn } from "storybook/test";

import { useTextSetting } from "@/components/settings/use-text-setting";

import { StyleGuideSettings } from "./style-guide-settings";

function StyleGuideSettingsDemo({ onSave }: { onSave: (value: string) => Promise<unknown> }) {
  return (
    <StyleGuideSettings
      styleGuide={useTextSetting({
        saved: "Friendly and short. Say **you**, never *the user*.",
        onSave,
        failed: "Couldn't save the project settings",
      })}
    />
  );
}

const meta = {
  title: "Packages/Projects/Editing project settings/Style guide",
  component: StyleGuideSettingsDemo,
  args: { onSave: fn(async () => undefined) },
} satisfies Meta<typeof StyleGuideSettingsDemo>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("textbox", { name: "Style guide" })).toBeInTheDocument();
    await expect(
      canvas.queryByRole("button", { name: "Save Style guide" }),
    ).not.toBeInTheDocument();
  },
};

/** Save and Cancel are under the editor once its text changes. */
export const SaveFailed: Story = {
  args: { onSave: fn(() => Promise.reject(new Error("Only project managers can change them."))) },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole("textbox", { name: "Style guide" }));
    await userEvent.paste("New: ");
    await userEvent.click(await canvas.findByRole("button", { name: "Save Style guide" }));
    await expect(await canvas.findByRole("alert")).toHaveTextContent("Only project managers");
  },
};
