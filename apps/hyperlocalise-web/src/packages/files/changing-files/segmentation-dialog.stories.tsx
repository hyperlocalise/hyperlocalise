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
import { expect, fn, screen, userEvent, waitFor } from "storybook/test";

import { FailureNotice } from "@/components/ui/failure-notice";

import { SegmentationDialog } from "./segmentation-dialog";

const SAVED = {
  enabled: false,
  template: "default",
  customSrxXml: null,
  supportsSegmentation: true,
} as const;

const meta = {
  title: "Packages/Files/Changing files/Segmentation Dialog",
  component: SegmentationDialog,
  parameters: { layout: "fullscreen" },
  args: { open: true, onOpenChange: fn(), settings: SAVED, onSave: fn() },
} satisfies Meta<typeof SegmentationDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

const save = () => userEvent.click(screen.getByRole("button", { name: "Save" }));

export const Off: Story = {
  play: async ({ args }) => {
    const split = await screen.findByRole("combobox", { name: "Split strings" });
    await expect(split).toHaveTextContent("Off");
    await userEvent.click(split);
    await userEvent.click(await screen.findByRole("option", { name: /^By sentence/ }));
    await expect(screen.getByRole("group", { name: "Split strings" })).toHaveTextContent(
      "Built-in rules for general prose.",
    );
    await save();
    await expect(args.onSave).toHaveBeenCalledWith({
      enabled: true,
      template: "default",
      customSrxXml: null,
    });
  },
};
export const Markdown: Story = {
  args: { settings: { ...SAVED, enabled: true, template: "markdown" } },
};
/** The rules get a wider dialog, and Save stays in view while they scroll. */
export const CustomRules: Story = {
  args: { settings: { ...SAVED, enabled: true, template: "custom" } },
  play: async ({ args }) => {
    await expect(await screen.findByRole("combobox", { name: "Split strings" })).toHaveTextContent(
      "Custom rules",
    );
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "Save" }).getBoundingClientRect().bottom,
      ).toBeLessThanOrEqual(window.innerHeight),
    );
    await save();
    await expect(args.onSave).toHaveBeenCalledWith({
      enabled: true,
      template: "custom",
      customSrxXml: expect.stringContaining("<srx"),
    });
  },
};
export const CustomRulesNotReadable: Story = {
  args: { settings: { ...SAVED, enabled: true, template: "custom", customSrxXml: "<srx" } },
};
export const NotSupported: Story = {
  args: { settings: { ...SAVED, supportsSegmentation: false } },
};
export const Loading: Story = { args: { settings: null } };
export const NotLoaded: Story = {
  args: {
    settings: null,
    loadFailure: {
      reason: "The file is no longer in the project.",
      retrying: false,
      onRetry: fn(),
    },
  },
};
export const NotSaved: Story = {
  args: {
    settings: { ...SAVED, enabled: true },
    failure: (
      <FailureNotice
        title="Couldn't save the segmentation settings"
        reason="Only managers can change this file's settings."
      />
    ),
  },
};
