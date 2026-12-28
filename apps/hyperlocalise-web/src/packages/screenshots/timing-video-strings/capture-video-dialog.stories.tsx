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
import { expect, fn, userEvent, within } from "storybook/test";

import type { ProjectScreenshotKeyOption } from "@/packages/screenshots/matching-strings/match-strings-dialog";

import { videoFixture, videoSuggestionsFixture } from "./capture-video.fixture";
import { CaptureVideoDialog } from "./capture-video-dialog";

const meta = {
  title: "Packages/Screenshots/Timing video strings/Capture Video Dialog",
  component: CaptureVideoDialog,
  tags: ["autodocs"],
  args: {
    open: true,
    onOpenChange: fn(),
    name: "Product tour",
    video: videoFixture(),
    isLoading: false,
    isError: false,
    onReload: fn(),
    canChange: true,
    inherited: false,
    isSaving: false,
    onAddRange: fn(),
    onRemoveRange: fn(),
    onSetCaptions: fn(),
    onSearchKeys: fn(async (): Promise<ProjectScreenshotKeyOption[]> => []),
  },
} satisfies Meta<typeof CaptureVideoDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

const videoSuggestionActions = {
  progress: null,
  onSearch: fn(),
  onStop: fn(),
  onAccept: fn(),
  onDismiss: fn(),
};

/** When each string is on screen. */
export const Default: Story = {
  play: async ({ args }) => {
    const dialog = within(document.body);
    await userEvent.type(await dialog.findByLabelText("End"), "9:00");
    await expect(dialog.getByText(/Enter times like/)).toBeInTheDocument();
    await userEvent.click(dialog.getByRole("button", { name: "Remove Create account at 0:01.5" }));
    await expect(args.onRemoveRange).toHaveBeenCalledWith("range-1");
  },
};

/** Text found on screen, to accept or dismiss. */
export const Suggestions: Story = {
  args: {
    suggestions: { ...videoSuggestionActions, search: videoSuggestionsFixture() },
    onSearchKeys: fn(async () => [
      { id: "key-terms", key: "legal.terms", sourceText: "Terms of service" },
    ]),
  },
  play: async ({ args }) => {
    const { onAccept, onDismiss } = args.suggestions!;
    const dialog = within(document.body);
    await expect(await dialog.findByText("3 suggestions to check")).toBeInTheDocument();

    // The text two strings share is left for a person to choose.
    await userEvent.click(dialog.getByRole("button", { name: "Accept 2 clear matches" }));
    await expect(onAccept).toHaveBeenLastCalledWith([
      { id: "suggestion-1", translationKeyId: "key-welcome.title", startMs: 0, endMs: 1500 },
      { id: "suggestion-3", translationKeyId: "key-signup.terms", startMs: 2000, endMs: 4000 },
    ]);
    await userEvent.click(dialog.getByRole("combobox", { name: "String on screen at 0:00.5" }));
    await userEvent.click(await dialog.findByRole("option", { name: /checkout\.continue/ }));
    await userEvent.click(dialog.getByRole("button", { name: "Accept Continue at 0:00.5" }));
    await expect(onAccept).toHaveBeenLastCalledWith([
      {
        id: "suggestion-2",
        translationKeyId: "key-checkout.continue",
        startMs: 500,
        endMs: 2000,
      },
    ]);
    await userEvent.click(
      dialog.getByRole("button", { name: "Dismiss Welcome to Acme at 0:00.0" }),
    );
    await expect(onDismiss).toHaveBeenCalledWith("suggestion-1");

    // Correct the times and the string.
    await userEvent.click(dialog.getByRole("button", { name: /^Edit By signing up/ }));
    const row = within(dialog.getByRole("button", { name: /^Edit By signing up/ }).closest("li")!);
    const end = row.getByRole("textbox", { name: "End" });
    await userEvent.clear(end);
    await userEvent.type(end, "9:00");
    await expect(row.getByRole("button", { name: /^Accept By signing up/ })).toBeDisabled();
    await userEvent.clear(end);
    await userEvent.type(end, "0:03.5");
    await userEvent.click(await row.findByRole("button", { name: "Bind" }));
    await expect(onAccept).toHaveBeenLastCalledWith([
      { id: "suggestion-3", translationKeyId: "key-terms", startMs: 2000, endMs: 3500 },
    ]);
  },
};

/** The recording is being read, to find its strings. */
export const Reading: Story = {
  args: {
    suggestions: {
      ...videoSuggestionActions,
      search: videoSuggestionsFixture({ scan: null, suggestions: [] }),
      progress: { phase: "reading", completed: 42, total: 120 },
    },
  },
  play: async ({ args }) => {
    const dialog = within(document.body);
    await expect(await dialog.findByText("Reading the recording")).toBeInTheDocument();
    await userEvent.click(await dialog.findByRole("button", { name: "Stop" }));
    await expect(args.suggestions!.onStop).toHaveBeenCalled();
  },
};

/** The search for strings stopped early. */
export const SearchFailed: Story = {
  args: {
    suggestions: {
      ...videoSuggestionActions,
      search: videoSuggestionsFixture({
        scan: {
          ...videoSuggestionsFixture().scan!,
          status: "failed",
          error: "timed_out",
          completedAt: null,
        },
        suggestions: [],
      }),
    },
  },
  play: async ({ args }) => {
    const dialog = within(document.body);
    await expect(await dialog.findByText(/The search didn't finish/)).toBeInTheDocument();
    await userEvent.click(dialog.getByRole("button", { name: "Suggest strings" }));
    await expect(args.suggestions!.onSearch).toHaveBeenCalled();
  },
};
