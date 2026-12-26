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
import { sampleAiCost } from "@/components/ui/ai-cost.fixture";
import { expect, fn, screen, userEvent, waitFor } from "storybook/test";

import { ContentEditorFileGenerateDialog } from "./file-generate-dialog";

const meta = {
  title: "Packages/Content editor/Generating files/File Generate Dialog",
  component: ContentEditorFileGenerateDialog,
  args: {
    open: true,
    onOpenChange: fn(),
    mode: "generate",
    viewerId: "docx",
    onSubmit: fn(),
  },
} satisfies Meta<typeof ContentEditorFileGenerateDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Document: Story = {};

/** The text found in the image and its translations go with the request. */
export const Image: Story = {
  args: {
    aiCost: sampleAiCost(0.21),
    mode: "regenerate",
    viewerId: "image",
    imageContext: { targetLocale: "de", layerCount: 4, hasUnsavedLayers: true },
  },
};

/** The app says why it refused the work. */
export const Refused: Story = {
  args: {
    onSubmit: fn(() => Promise.reject(new Error("refused"))),
    describeRefusal: () => "Your AI credit is used up.",
  },
  play: async () => {
    await userEvent.click(await screen.findByRole("button", { name: "Generate" }));
    const reason = await screen.findByText(/Your AI credit is used up/);
    await waitFor(() => expect(reason).toBeVisible());
  },
};
