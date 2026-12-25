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

import { videoFixture } from "@/components/content-editor/intelligence/content-editor-video-preview.fixture";

import { ProjectCaptureBindingsDialog } from "./project-capture-bindings-dialog";
import {
  projectCaptureNodesFixture,
  projectCaptureUploadsFixture,
  projectCapturesFixture,
  videoSuggestionsFixture,
} from "./project-captures.fixture";
import { ProjectCaptureVideoDialog } from "./project-capture-video-dialog";
import { ProjectCapturesSectionView } from "./project-captures-section-view";

const meta = {
  title: "App/Project/Screenshots/HTML previews",
  component: ProjectCapturesSectionView,
  parameters: { layout: "padded" },
  args: {
    captures: projectCapturesFixture,
    truncated: false,
    canManage: true,
    isLoading: false,
    isError: false,
    onRetry: fn(),
    search: "",
    onSearchChange: fn(),
    uploads: [],
    onUploadFiles: fn(),
    onClearUploads: fn(),
    onOpenBindings: fn(),
    onOpenVideo: fn(),
    onDelete: fn(async () => {}),
    isDeleting: false,
  },
} satisfies Meta<typeof ProjectCapturesSectionView>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Populated: Story = {
  play: async ({ canvas, args }) => {
    await expect(canvas.getByRole("heading", { name: /HTML previews/ })).toBeInTheDocument();
    // The three captures of one story are one card with viewport and variant choices.
    await expect(canvas.getAllByText("Checkout / Button")).toHaveLength(1);
    await userEvent.click(canvas.getByRole("button", { name: "375×812" }));
    await expect(canvas.getByText("2 nodes need a string")).toBeInTheDocument();
    await userEvent.click(canvas.getByText("2 nodes need a string"));
    await expect(args.onOpenBindings).toHaveBeenCalled();
    await expect(canvas.getByText("Last upload was refused")).toBeInTheDocument();
    await expect(canvas.getByText("and 1 more problem")).toBeInTheDocument();
  },
};

export const ReadOnly: Story = { args: { canManage: false } };

export const Uploading: Story = { args: { uploads: projectCaptureUploadsFixture } };

export const Empty: Story = {
  args: { captures: [] },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("No HTML previews or videos yet")).toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: /Upload preview/ })).toBeInTheDocument();
  },
};

export const EmptyReadOnly: Story = {
  args: { captures: [], canManage: false },
  play: async ({ canvas }) => {
    // Image-only projects show nothing extra to people who cannot upload.
    await expect(canvas.queryByRole("heading", { name: /HTML previews/ })).toBeNull();
  },
};

export const Loading: Story = { args: { captures: [], isLoading: true } };

export const Bindings: StoryObj<typeof ProjectCaptureBindingsDialog> = {
  render: (args) => <ProjectCaptureBindingsDialog {...args} />,
  args: {
    open: true,
    onOpenChange: fn(),
    name: "Checkout / Button",
    branchName: "main",
    nodes: projectCaptureNodesFixture,
    isLoading: false,
    isError: false,
    canChange: true,
    inherited: false,
    pendingNodeId: null,
    onBind: fn(),
    onSearchKeys: fn(async () => [
      { id: "k9", key: "promo.banner.title", sourceText: "Holiday sale" },
    ]),
  },
};

/** While one binding is saved, every row waits, so replies cannot arrive out of order. */
export const SavingBinding: StoryObj<typeof ProjectCaptureBindingsDialog> = {
  ...Bindings,
  args: { ...Bindings.args, pendingNodeId: "save" },
  play: async () => {
    const dialog = within(document.body);
    const binds = await dialog.findAllByRole("button", { name: "Bind" });
    await expect(binds.length).toBeGreaterThan(0);
    // The busy one keeps focus, so it is marked with aria-disabled only.
    for (const button of binds) {
      await expect(button.matches(":disabled, [aria-disabled=true]")).toBe(true);
    }
    await expect(dialog.getByRole("button", { name: "Remove" })).toBeDisabled();
  },
};

const videoSuggestionActions = {
  progress: null,
  onSearch: fn(),
  onStop: fn(),
  onAccept: fn(),
  onDismiss: fn(),
};

export const Video: StoryObj<typeof ProjectCaptureVideoDialog> = {
  render: (args) => <ProjectCaptureVideoDialog {...args} />,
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
    onSearchKeys: fn(async () => []),
  },
  play: async ({ args }) => {
    const dialog = within(document.body);
    await userEvent.type(await dialog.findByLabelText("End"), "9:00");
    await expect(dialog.getByText(/Enter times like/)).toBeInTheDocument();
    await userEvent.click(dialog.getByRole("button", { name: "Remove Create account at 0:01.5" }));
    await expect(args.onRemoveRange).toHaveBeenCalledWith("range-1");
  },
};

export const VideoSuggestions: StoryObj<typeof ProjectCaptureVideoDialog> = {
  ...Video,
  args: {
    ...Video.args,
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
    await userEvent.click(dialog.getByRole("button", { name: "Dismiss Welcome to Acme at 0:00" }));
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

export const VideoReading: StoryObj<typeof ProjectCaptureVideoDialog> = {
  ...Video,
  args: {
    ...Video.args,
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

export const VideoSearchFailed: StoryObj<typeof ProjectCaptureVideoDialog> = {
  ...Video,
  args: {
    ...Video.args,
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
