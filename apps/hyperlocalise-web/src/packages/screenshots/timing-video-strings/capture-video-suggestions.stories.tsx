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

import { videoSuggestionsFixture } from "./capture-video.fixture";
import { CaptureVideoSuggestions } from "./capture-video-suggestions";

const meta = {
  title: "Packages/Screenshots/Timing video strings/Capture Video Suggestions",
  component: CaptureVideoSuggestions,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
  args: {
    search: videoSuggestionsFixture(),
    progress: null,
    durationMs: 4000,
    isSaving: false,
    onSearch: () => undefined,
    onStop: () => undefined,
    onAccept: () => undefined,
    onDismiss: () => undefined,
    onSeek: () => undefined,
    currentTime: () => "0:02",
    onSearchKeys: async () => [],
  },
} satisfies Meta<typeof CaptureVideoSuggestions>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Strings found on screen, to accept, correct or dismiss. */
export const Default: Story = {};

/** Nothing has been searched yet. */
export const NotSearched: Story = {
  args: { search: videoSuggestionsFixture({ scan: null, suggestions: [] }) },
};

/** The recording is being read. */
export const Reading: Story = {
  args: {
    search: videoSuggestionsFixture({ scan: null, suggestions: [] }),
    progress: { phase: "reading", completed: 42, total: 120 },
  },
};
