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
import { useState } from "react";
import { expect, fn, screen, userEvent, waitFor } from "storybook/test";

import { sampleAiCost } from "@/components/ui/ai-cost.fixture";
import { Button } from "@/components/ui/button";

import { SmallAiCostsContext } from "@/packages/ai/pricing-small-actions/small-ai-costs";

import { DocumentTranslateDialog } from "./document-translate-dialog";

const meta = {
  title: "Packages/Documents/Editing documents/Document Translate Dialog",
  component: DocumentTranslateDialog,
  tags: ["autodocs"],
  argTypes: { open: { control: false }, counts: { control: false } },
  args: {
    open: false,
    onOpenChange: fn(),
    counts: { untranslated: 4, all: 12 },
    onStart: fn(),
  },
  render: function Dialog(args) {
    const [open, setOpen] = useState(args.open);
    return (
      <>
        <Button variant="outline" onClick={() => setOpen(true)}>
          Translate document
        </Button>
        <DocumentTranslateDialog
          {...args}
          open={open}
          onOpenChange={(next) => {
            setOpen(next);
            args.onOpenChange(next);
          }}
        />
      </>
    );
  },
} satisfies Meta<typeof DocumentTranslateDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

/** People choose what to translate, and can add instructions. */
export const Default: Story = {
  play: async ({ args, canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Translate document" }));
    const dialog = await screen.findByRole("dialog");
    await waitFor(() => expect(dialog).toBeVisible());
    await userEvent.type(screen.getByRole("textbox"), "Use du, not Sie");
    await userEvent.click(screen.getByRole("button", { name: "Translate" }));
    await expect(args.onStart).toHaveBeenCalledWith("untranslated", "Use du, not Sie");
  },
};

/** Only the whole document can be translated again. */
export const EverythingTranslated: Story = {
  args: { counts: { untranslated: 0, all: 12 } },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Translate document" }));
    const dialog = await screen.findByRole("dialog");
    await waitFor(() => expect(dialog).toBeVisible());
    await userEvent.click(screen.getByRole("combobox"));
    await expect(await screen.findAllByRole("option")).toHaveLength(1);
  },
};

/** Each block is a request of its own, so the cost follows what people choose. */
export const WithCost: Story = {
  args: { counts: { untranslated: 40, all: 120 } },
  decorators: [
    (Story) => (
      <SmallAiCostsContext value={{ passage: sampleAiCost(0.005) }}>
        <Story />
      </SmallAiCostsContext>
    ),
  ],
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Translate document" }));
    await waitFor(() => expect(screen.getByRole("img", { name: "about $0.20" })).toBeVisible());
  },
};
