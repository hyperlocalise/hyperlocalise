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

import { Box } from "@/components/ui/layout/box";
import { Rows } from "@/components/ui/layout/rows";

import { ContentEditorImageFileViewerPane } from "./image-file-viewer";
import { SAMPLE_VIDEO_EN } from "@/packages/content-editor/editing-videos/video-samples.fixture";
import { ContentEditorImagePreview } from "./image-preview";
import { SAMPLE_IMAGE_SOURCE, SAMPLE_VIDEO } from "./media-samples.fixture";
import { ContentEditorVideoFileViewerPane } from "./video-file-viewer";
import { ContentEditorVideoPreview } from "./video-preview";

const meta = {
  title: "Packages/Content editor/Showing files/Media Viewers",
  component: ContentEditorImageFileViewerPane,
  args: { role: "source", src: SAMPLE_IMAGE_SOURCE },
} satisfies Meta<typeof ContentEditorImageFileViewerPane>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Image: Story = {};

export const ImageNotTranslated: Story = { args: { role: "target", src: null } };

export const ImageLoading: Story = { args: { isLoading: true } };

export const Video: Story = {
  render: () => <ContentEditorVideoFileViewerPane role="source" src={SAMPLE_VIDEO} />,
};

export const VideoNotTranslated: Story = {
  render: () => <ContentEditorVideoFileViewerPane role="target" src={null} />,
};

/** In a list, `fixedFrame` keeps the height of a row while its picture loads. */
export const Previews: Story = {
  render: () => (
    <Box width="full" maxWidth="article">
      <Rows spacing="2u">
        <ContentEditorImagePreview src={SAMPLE_IMAGE_SOURCE} alt="Landing page" />
        <ContentEditorImagePreview
          src={SAMPLE_IMAGE_SOURCE}
          alt="Landing page in a row"
          className="h-24"
          fixedFrame
        />
        <ContentEditorImagePreview src={null} alt="" />
        <ContentEditorVideoPreview src={SAMPLE_VIDEO_EN} className="h-40" fixedFrame />
        <ContentEditorVideoPreview src={null} />
      </Rows>
    </Box>
  ),
};
