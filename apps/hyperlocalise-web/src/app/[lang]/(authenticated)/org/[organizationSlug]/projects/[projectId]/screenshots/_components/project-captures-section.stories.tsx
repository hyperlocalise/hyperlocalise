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
    onDelete: fn(async () => true),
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
