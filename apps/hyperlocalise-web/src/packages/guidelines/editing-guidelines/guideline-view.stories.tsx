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
import { expect, fn, waitFor } from "storybook/test";

import { GuidelineView } from "./guideline-view";
import { exampleGuideline } from "./guidelines.fixture";

const meta = {
  title: "Packages/Guidelines/Editing guidelines/Guideline",
  component: GuidelineView,
  parameters: { layout: "padded" },
  args: {
    guideline: exampleGuideline(),
    loading: false,
    onRetry: fn(),
    backLink: <a href="#guidelines">Guidelines</a>,
    canEdit: true,
    onAlwaysApplyChange: fn(async () => undefined),
    onDownload: async () => undefined,
    renderEditDialog: () => null,
  },
} satisfies Meta<typeof GuidelineView>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("switch", { name: "Always apply" }));
    const mark = await canvas.findByText("Saved");
    await waitFor(() => expect(mark).toBeVisible());
  },
};

export const DownloadFailed: Story = {
  args: {
    onDownload: async () => {
      throw new Error("The file is gone.");
    },
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Download" }));
    await expect(await canvas.findByRole("alert")).toHaveTextContent("The file is gone.");
  },
};

export const NoPreview: Story = {
  args: {
    guideline: exampleGuideline({
      title: "Legal glossary",
      filename: "legal.pdf",
      contentType: "application/pdf",
      content: "",
      locales: ["fr-FR", "de-DE"],
      isGlobal: false,
    }),
  },
};

export const Empty: Story = {
  args: { guideline: exampleGuideline({ content: "", characterCount: 0, status: "processing" }) },
};

export const ReadOnly: Story = { args: { canEdit: false } };

export const Loading: Story = { args: { guideline: null, loading: true } };

export const LoadFailed: Story = { args: { guideline: null } };
