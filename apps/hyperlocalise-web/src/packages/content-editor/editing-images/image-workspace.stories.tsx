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
import { expect, fn, userEvent, within } from "storybook/test";

import {
  SAMPLE_IMAGE_SOURCE,
  SAMPLE_IMAGE_TARGET,
} from "@/packages/content-editor/showing-files/media-samples.fixture";

import { sampleImageText } from "./image-samples.fixture";
import type { ImageTextRequests } from "./image-text-requests";
import { ContentEditorImageWorkspace } from "./image-workspace";

const keepsText: ImageTextRequests = {
  load: async () => sampleImageText,
  extract: async () => sampleImageText,
  save: async (layers) => layers,
};
const textNotFoundYet: ImageTextRequests = { ...keepsText, load: async () => null };

const refusesText: ImageTextRequests = {
  ...textNotFoundYet,
  extract: () => Promise.reject(new Error("refused")),
};

const textRequestsFor = () => keepsText;
const noTextRequestsFor = () => textNotFoundYet;
const refusedTextRequestsFor = () => refusesText;

const meta = {
  title: "Packages/Content editor/Editing images/Image Workspace",
  component: ContentEditorImageWorkspace,
  parameters: { layout: "fullscreen" },
  args: {
    sourceSrc: SAMPLE_IMAGE_SOURCE,
    targetSrc: SAMPLE_IMAGE_TARGET,
    sourceLocale: "en",
    targetLocale: "de",
    sourcePaneVisible: false,
    canEdit: true,
    isBusy: false,
    isLoading: false,
    actions: null,
    onDirtyChange: fn(),
    onRegenerate: fn(async () => {}),
    onEdit: fn(async () => {}),
    onSourcePaneVisibleChange: fn(),
    textRequestsFor,
  },
} satisfies Meta<typeof ContentEditorImageWorkspace>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Translated: Story = {};

/** The frames are on the translated image, and picking a text stays on it. */
export const FramesOnTranslated: Story = {
  play: async ({ canvas }) => {
    const translated = within(await canvas.findByRole("region", { name: "Localised image" }));
    const frame = await translated.findByRole("button", { name: "Select text layer 2" });
    await userEvent.click(frame);
    await expect(frame).toHaveAttribute("aria-pressed", "true");
    await expect(canvas.getByRole("region", { name: "Localised image" })).toBeVisible();

    await userEvent.click(canvas.getByRole("button", { name: "Hide text regions" }));
    await expect(translated.queryByRole("button", { name: "Select text layer 2" })).toBeNull();
  },
};

export const SideBySide: Story = { args: { sourcePaneVisible: true } };

export const NotTranslated: Story = {
  args: { targetSrc: null, textRequestsFor: noTextRequestsFor },
};

export const FindsText: Story = {
  args: { textRequestsFor: noTextRequestsFor },
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Extract text" }));
    await expect(await canvas.findByDisplayValue("Ship in every language")).toBeVisible();
  },
};

/** The app says why it refused the work, so there is no button to try again. */
export const Refused: Story = {
  args: {
    textRequestsFor: refusedTextRequestsFor,
    describeRefusal: () => "Your AI credit is used up.",
  },
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Extract text" }));
    await expect(await canvas.findByRole("alert")).toHaveTextContent("Your AI credit is used up.");
    await expect(canvas.queryByRole("button", { name: "Try again" })).toBeNull();
  },
};

export const ReadOnly: Story = { args: { canEdit: false } };
