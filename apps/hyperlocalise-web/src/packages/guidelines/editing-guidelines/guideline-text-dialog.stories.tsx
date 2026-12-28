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

import { GuidelineTextDialog } from "./guideline-text-dialog";
import { exampleGuideline, notionSource } from "./guidelines.fixture";

const meta = {
  title: "Packages/Guidelines/Editing guidelines/Text dialog",
  component: GuidelineTextDialog,
  parameters: { layout: "padded" },
  args: { open: true, onOpenChange: fn(), onSave: fn(async () => undefined) },
} satisfies Meta<typeof GuidelineTextDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The template fills the text, and the title when it is empty. */
export const Create: Story = {
  play: async ({ args }) => {
    await userEvent.click(await screen.findByRole("button", { name: "Use template" }));
    await userEvent.click(screen.getByRole("button", { name: "Save guideline" }));
    await waitFor(() =>
      expect(args.onSave).toHaveBeenCalledWith({
        title: "Brand Style and Content Guide",
        file: expect.any(File),
      }),
    );
    await waitFor(() => expect(args.onOpenChange).toHaveBeenCalledWith(false));
  },
};

/** What is missing shows under its field, and goes once people type. */
export const NothingWritten: Story = {
  play: async ({ args }) => {
    await userEvent.click(await screen.findByRole("button", { name: "Save guideline" }));
    await waitFor(() => expect(screen.getByText("Enter a title.")).toBeVisible());
    await expect(screen.getByText("Enter some content.")).toBeInTheDocument();
    await userEvent.type(screen.getByRole("textbox", { name: "Title" }), "Tone");
    await expect(screen.queryByText("Enter a title.")).not.toBeInTheDocument();
    await expect(args.onSave).not.toHaveBeenCalled();
  },
};

export const EditText: Story = {
  args: {
    guideline: exampleGuideline(),
    savedText: { guidelineId: "brand", content: "Keep product names in English." },
  },
};

export const LoadingText: Story = { args: { guideline: exampleGuideline() } };

export const LoadingTextFailed: Story = {
  args: { guideline: exampleGuideline(), savedTextFailed: true },
};

/** The text is edited in Notion. */
export const LinkedToNotion: Story = {
  args: { guideline: exampleGuideline({ source: notionSource }) },
};

export const EditPdf: Story = {
  args: {
    guideline: exampleGuideline({
      title: "Legal glossary",
      filename: "legal.pdf",
      contentType: "application/pdf",
    }),
  },
};
