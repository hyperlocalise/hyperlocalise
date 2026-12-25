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
import { useState } from "react";
import { fn } from "storybook/test";

import { SAMPLE_VIDEO } from "@/packages/content-editor/showing-files/media-samples.fixture";
import type { VideoRefinements } from "@/lib/projects/files/video-refinements";

import { ContentEditorVideoInspector } from "./video-inspector";
import { ContentEditorVideoWorkspace } from "./video-workspace";

const meta = {
  title: "Packages/Content editor/Editing videos/Video Workspace",
  component: ContentEditorVideoWorkspace,
  parameters: { layout: "fullscreen" },
  args: {
    sourceSrc: SAMPLE_VIDEO,
    targetSrc: SAMPLE_VIDEO,
    sourceLocale: "en",
    targetLocale: "de",
    sourcePaneVisible: false,
    canEdit: true,
    isBusy: false,
    isLoading: false,
    actions: null,
    onDirtyChange: fn(),
    onRegenerate: fn(async () => {}),
  },
} satisfies Meta<typeof ContentEditorVideoWorkspace>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Translated: Story = {};

export const SideBySide: Story = { args: { sourcePaneVisible: true } };

export const NotTranslated: Story = { args: { targetSrc: null } };

export const ReadOnly: Story = { args: { canEdit: false } };

function TextOnScreen() {
  const [draft, setDraft] = useState<VideoRefinements>({
    preserveSpeech: false,
    voice: "Warm and unhurried",
    background: "",
    elements: [
      { id: "title", timestamp: 1.5, text: "Start now", replacement: "", keepOriginal: false },
      { id: "brand", timestamp: 4, text: "Acme", replacement: "", keepOriginal: true },
    ],
  });
  const [selected, setSelected] = useState<string | null>("title");
  const [tab, setTab] = useState("text");
  return (
    <ContentEditorVideoInspector
      draft={draft}
      onChange={setDraft}
      selectedId={selected}
      onSelect={setSelected}
      onExtract={fn()}
      canExtract
      frameReady
      extracting={false}
      canEdit
      isBusy={false}
      targetLocale="de"
      timestamp={1.5}
      tab={tab}
      onTabChange={setTab}
    />
  );
}

/** The panel beside the video, with the text found on screen. */
export const Inspector: Story = { render: () => <TextOnScreen /> };
