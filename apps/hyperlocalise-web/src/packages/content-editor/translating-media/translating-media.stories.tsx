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
import { expect, waitFor, fn, within, userEvent } from "storybook/test";

import { Rows } from "@/components/ui/layout/rows";
import type { ContentEditorSegment } from "@/packages/strings/describing-strings/string-types";

import {
  ContentEditorEditorImageSourceSection,
  ContentEditorEditorImageTargetSection,
} from "./image-sections";
import { UploadMediaButton } from "./upload-media-file";
import {
  ContentEditorEditorVideoSourceSection,
  ContentEditorEditorVideoTargetSection,
} from "./video-sections";

const picture = (text: string, fill: string) =>
  `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360"><rect width="640" height="360" fill="${fill}"/><text x="40" y="190" font-family="sans-serif" font-size="44" fill="#fff">${text}</text></svg>`)}`;

const image: ContentEditorSegment = {
  id: "hero",
  index: 1,
  key: "home.hero",
  sourceText: "hero.png",
  targetText: "",
  sourceLocale: "en-US",
  targetLocale: "de",
  sourcePath: "images/hero.png",
  status: "pending",
  contentKind: "image_file",
  sourceAssetUrl: picture("Ship in every language", "#2446a8"),
  targetAssetUrl: picture("In jeder Sprache liefern", "#2446a8"),
};

const video: ContentEditorSegment = {
  ...image,
  id: "tour",
  key: "home.tour",
  sourceText: "tour.mp4",
  sourcePath: "videos/tour.mp4",
  contentKind: "video_file",
  sourceAssetUrl: null,
  targetAssetUrl: null,
};

function ImageSections({
  segment,
  isGenerating = false,
}: {
  segment: ContentEditorSegment;
  isGenerating?: boolean;
}) {
  return (
    <Rows spacing="3u">
      <ContentEditorEditorImageSourceSection segment={segment} canEdit onRegenerate={fn()} />
      <ContentEditorEditorImageTargetSection
        segment={segment}
        canEdit
        isGenerating={isGenerating}
        onUpload={fn()}
        onRegenerate={fn()}
      />
    </Rows>
  );
}

const meta = {
  title: "CAT/Image and video strings",
  component: ImageSections,
  args: { segment: image },
  parameters: { controls: { exclude: ["segment"] } },
} satisfies Meta<typeof ImageSections>;

// The file input itself is hidden, so it takes no pointer.
const uploader = userEvent.setup({ pointerEventsCheck: 0 });

export default meta;
type Story = StoryObj<typeof meta>;

export const Image: Story = {
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getAllByRole("img").length).toBeGreaterThan(1);
  },
};

export const ImageWithoutTranslation: Story = {
  args: { segment: { ...image, targetAssetUrl: null } },
};

/** The image is approved, and the person can't approve in its language. */
export const ApprovedNeedsReviewer: Story = {
  render: () => (
    <ContentEditorEditorImageTargetSection
      segment={{ ...image, status: "reviewed" }}
      canEdit
      needsReviewer
      onUpload={fn()}
      onRegenerate={fn()}
    />
  ),
  play: async ({ canvas }) => {
    await expect(await canvas.findByText(/Ask a reviewer to change it/)).toBeVisible();
    await expect(canvas.queryByRole("button", { name: /Upload|Regenerate/ })).toBeNull();
  },
};

export const ImageBeingMade: Story = {
  args: { segment: { ...image, targetAssetUrl: null }, isGenerating: true },
};

/** How far the new image is, below the buttons. */
export const ImageUploading: Story = {
  render: () => (
    <ContentEditorEditorImageTargetSection
      segment={image}
      canEdit
      onUpload={(_, onSent) => {
        onSent?.(68, 100);
        return new Promise(() => {});
      }}
    />
  ),
  play: async ({ canvas, canvasElement }) => {
    const input = canvasElement.querySelector<HTMLInputElement>('input[type="file"]')!;
    await uploader.upload(
      input,
      new File(["x".repeat(900_000)], "hero-de.png", { type: "image/png" }),
    );
    await expect(await canvas.findByText(/68%/)).toBeVisible();
    await expect(canvas.getByRole("button", { name: "Upload image" })).toBeDisabled();
  },
};

/** The button on its own. It stays quiet about a failure, because the string says why. */
export const UploadButton: Story = {
  render: () => (
    <UploadMediaButton accept="image/png" onUpload={() => Promise.reject(new Error("Offline"))}>
      Upload image
    </UploadMediaButton>
  ),
  play: async ({ canvas, canvasElement }) => {
    const input = canvasElement.querySelector<HTMLInputElement>('input[type="file"]')!;
    await uploader.upload(input, new File(["x"], "hero-de.png", { type: "image/png" }));
    await waitFor(() => expect(canvas.getByRole("button", { name: "Upload image" })).toBeEnabled());
    await expect(canvas.queryByText("hero-de.png")).toBeNull();
  },
};

export const VideoWithoutTranslation: Story = {
  render: () => (
    <Rows spacing="3u">
      <ContentEditorEditorVideoSourceSection segment={video} canEdit onRegenerate={fn()} />
      <ContentEditorEditorVideoTargetSection
        segment={video}
        canEdit
        onUpload={fn()}
        onRegenerate={fn()}
      />
    </Rows>
  ),
};
