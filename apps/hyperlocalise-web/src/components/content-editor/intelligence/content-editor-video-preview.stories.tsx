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
import { useState, type ComponentProps } from "react";
import { expect } from "storybook/test";

import { Textarea } from "@/components/ui/textarea";
import { err, ok } from "@/lib/primitives/result/results";

import { ContentEditorVideoPreview } from "./content-editor-video-preview";
import { videoAssetFixture } from "./content-editor-video-preview.fixture";
import { videoFixture } from "@/packages/screenshots/timing-video-strings/capture-video.fixture";

function PreviewWithDraft(props: ComponentProps<typeof ContentEditorVideoPreview>) {
  const [draft, setDraft] = useState(props.targetText);
  return (
    <div className="mx-auto max-w-md space-y-3 p-4">
      <Textarea
        aria-label="Draft translation"
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
      />
      <ContentEditorVideoPreview {...props} targetText={draft} />
    </div>
  );
}

const meta = {
  title: "Content Editor/Video preview",
  component: ContentEditorVideoPreview,
  parameters: { layout: "fullscreen" },
  render: (args) => <PreviewWithDraft {...args} />,
  args: {
    assets: [videoAssetFixture()],
    segmentKey: "srt.0002",
    sourceText: "Tap Continue",
    targetText: "Touchez Continuer",
    sourceLocale: "en",
    targetLocale: "fr",
    loadVideo: async () => ok(videoFixture()),
  },
} satisfies Meta<typeof ContentEditorVideoPreview>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Caption: Story = {};

export const RecordedText: Story = {
  args: {
    segmentKey: "signup.cta",
    assets: [
      videoAssetFixture({
        captionSourcePath: null,
        occurrences: [{ kind: "video_range", startMs: 1500, endMs: 3000 }],
      }),
    ],
  },
};

export const Unavailable: Story = {
  args: { loadVideo: async () => err({ code: "load_failed" }) },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("button", { name: "Try again" })).toBeInTheDocument();
  },
};
