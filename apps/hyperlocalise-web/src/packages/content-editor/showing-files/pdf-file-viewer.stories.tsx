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
import { expect, waitFor } from "storybook/test";

import { samplePdfSrc } from "./media-samples.fixture";
import { ContentEditorPdfFileViewerPane } from "./pdf-file-viewer";

const meta = {
  title: "Packages/Content editor/Showing files/PDF Viewer",
  component: ContentEditorPdfFileViewerPane,
  args: { role: "source", filename: "terms.pdf", src: samplePdfSrc("Terms of service") },
  render: (args) => (
    <div className="flex h-screen flex-col">
      <ContentEditorPdfFileViewerPane {...args} />
    </div>
  ),
} satisfies Meta<typeof ContentEditorPdfFileViewerPane>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Source: Story = {
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(canvasElement.querySelector("canvas")).not.toBeNull(), {
      timeout: 10_000,
    });
  },
};

export const NotTranslated: Story = { args: { role: "target", src: null } };

export const Loading: Story = { args: { isLoading: true } };
