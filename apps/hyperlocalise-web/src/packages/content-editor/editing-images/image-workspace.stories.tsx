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
import { useSampleAgent } from "@/packages/content-editor/asking-the-agent/picture-agent.fixture";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";

import { SampleLanguages } from "@/packages/content-editor/arranging-pictures/picture-languages.fixture";
import {
  SAMPLE_IMAGE_SOURCE,
  SAMPLE_IMAGE_TARGET,
} from "@/packages/content-editor/showing-files/media-samples.fixture";

import type { ImageTextLayers } from "@/lib/projects/files/image-text-layers";
import { hundredImageTexts, sampleImageText, worstImageText } from "./image-samples.fixture";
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

const loadsText = (text: ImageTextLayers) => {
  const requests: ImageTextRequests = { ...keepsText, load: async () => text };
  return () => requests;
};

/** The choices of the `textRequestsFor` control, to look at the same screen with other texts. */
const TEXTS = {
  "Demo data": textRequestsFor,
  "Worst case": loadsText(worstImageText),
  "One text": loadsText({ ...sampleImageText, regions: sampleImageText.regions.slice(0, 1) }),
  "No text": loadsText({ ...sampleImageText, regions: [] }),
  "100 texts": loadsText(hundredImageTexts),
};

const meta = {
  title: "Packages/Content editor/Editing images/Image Workspace",
  component: ContentEditorImageWorkspace,
  parameters: { layout: "fullscreen" },
  // As high as the window, like in the app.
  decorators: [
    (Story) => (
      <div className="flex h-dvh flex-col">
        <Story />
      </div>
    ),
  ],
  argTypes: {
    textRequestsFor: {
      control: { type: "inline-radio" },
      options: Object.keys(TEXTS),
      mapping: TEXTS,
    },
  },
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

/** Every language with its own small picture. The original opens on the same stage. */
export const WithLanguages: Story = {
  args: {
    languages: (stage) => (
      <SampleLanguages
        {...stage}
        kind="image"
        sourceSrc={SAMPLE_IMAGE_SOURCE}
        targetSrc={SAMPLE_IMAGE_TARGET}
      />
    ),
  },
  play: async ({ canvas }) => {
    const original = await canvas.findByRole("button", { name: /^English.*Original/ });
    await userEvent.click(original);
    await expect(original).toHaveAttribute("aria-current", "true");
    await expect(canvas.getByRole("heading", { name: /^Original/ })).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: /^German.*Needs review/ }));
    await expect(canvas.getByRole("heading", { name: /^Localised/ })).toBeVisible();
  },
};

export const Translated: Story = {};

/** The agent's words go in the list, old beside new. A text someone changed meanwhile stays theirs. */
export const AskTheAgent: Story = {
  render: function AskTheAgentStory(args) {
    const agent = useSampleAgent([
      {
        answer: "I made texts 1 and 2 shorter, so they fit their frames.",
        words: { 1: "In jeder Sprache", 2: "Los geht’s" },
      },
    ]);
    return <ContentEditorImageWorkspace {...args} agent={agent} />;
  },
  play: async ({ canvas }) => {
    const field = (number: number) =>
      canvas.getByRole("textbox", { name: `Exact replacement ${number} (de)` });
    const ask = await canvas.findByRole("textbox", { name: "Ask the agent to change the words" });
    const before = (field(2) as HTMLTextAreaElement).value;

    await userEvent.type(ask, "Make both shorter{Enter}");
    await expect(canvas.getByText("The agent is working on the words…")).toBeVisible();
    // Typed while the agent works, so it stays.
    await userEvent.type(field(1), "!");
    await canvas.findByText(/^I made texts 1 and 2 shorter/);
    await waitFor(() => expect(field(2)).toHaveValue("Los geht’s"));
    await expect(field(1)).not.toHaveValue("In jeder Sprache");

    await userEvent.click(canvas.getByRole("button", { name: "Undo, text 2" }));
    await expect(field(2)).toHaveValue(before);
    await userEvent.click(canvas.getByRole("button", { name: "Use, text 1" }));
    await expect(field(1)).toHaveValue("In jeder Sprache");

    // Asked again, now with nobody typing.
    await userEvent.clear(field(1));
    await userEvent.type(ask, "Make both shorter{Enter}");
    await expect(await canvas.findByText("The agent changed 2 texts")).toBeVisible();
    await expect(canvas.getByRole("button", { name: "Keep, text 1" })).toBeInTheDocument();
  },
};

/** The frames are on the translated image, and picking a text opens its translation beside it. */
export const FramesOnTranslated: Story = {
  play: async ({ canvas }) => {
    const translated = within(await canvas.findByRole("region", { name: "Localised image" }));
    const frame = await translated.findByRole("button", { name: /^Select text layer 2/ });
    await userEvent.click(frame);
    await expect(frame).toHaveAttribute("aria-pressed", "true");
    await expect(canvas.getByRole("textbox", { name: "Exact replacement 2 (de)" })).toHaveFocus();

    await userEvent.click(canvas.getByRole("button", { name: "Hide text regions" }));
    await expect(translated.queryByRole("button", { name: /^Select text layer 2/ })).toBeNull();
  },
};

/** A changed text says so in the list, above it and on its frame, until the image is updated. */
export const ChangedText: Story = {
  play: async ({ canvas }) => {
    const first = await canvas.findByRole("textbox", { name: "Exact replacement 1 (de)" });
    await userEvent.clear(first);
    await userEvent.type(first, "Auslieferung in jeder einzelnen Sprache{Enter}");
    await expect(canvas.getByRole("textbox", { name: "Exact replacement 2 (de)" })).toHaveFocus();
    await expect(canvas.getByText("1 needs update")).toBeVisible();
    await userEvent.keyboard("Jetzt starten{Escape}");
    await expect(
      canvas.getByRole("button", { name: "Select text layer 2: Needs update, May not fit" }),
    ).toHaveFocus();
    await expect(canvas.getByText("2 need update")).toBeVisible();
  },
};

/** Holding S, or the button, puts the original in the place of the translated image. */
export const HoldToCompare: Story = {
  tags: ["!autodocs"],
  play: async ({ canvas }) => {
    await canvas.findByRole("textbox", { name: "Exact replacement 1 (de)" });
    const original = () => canvas.queryByRole("img", { name: "Original image" });
    const user = userEvent.setup();
    await expect(original()).toBeNull();
    await user.keyboard("{s>}");
    await expect(original()).toBeVisible();
    await user.keyboard("{/s}");
    await expect(original()).toBeNull();
    // In a field, S is a letter.
    const field = canvas.getByRole("textbox", { name: "Exact replacement 2 (de)" });
    await userEvent.type(field, "s");
    await expect(field).toHaveValue("s");
  },
};

/**
 * Long, tiny, overlapping, unreadable and right to left texts. The `textRequestsFor` control
 * switches between the demo data, this, one text, no text and 100 texts.
 */
export const WorstCase: Story = {
  args: { textRequestsFor: TEXTS["Worst case"] },
  play: async ({ canvas }) => {
    // The frame of a card is on the same place, and must not cover the texts on it.
    const small = await canvas.findByRole("button", { name: /^Select text layer 5/ });
    await waitFor(() => expect(small).toBeVisible());
    const { x, y, width, height } = small.getBoundingClientRect();
    const onTop = document.elementFromPoint(x + width / 2, y + height / 2);
    await expect(onTop?.closest("button")).toBe(small);
  },
};

/** The most texts an image can have. The list scrolls and the image stays in view. */
export const HundredTexts: Story = { args: { textRequestsFor: TEXTS["100 texts"] } };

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

/** The image is approved, and the person can't approve in its language. */
export const ApprovedNeedsReviewer: Story = {
  args: { canEdit: false, needsReviewer: true, isApproved: true, onEdit: fn(async () => {}) },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText(/Ask a reviewer to change it/)).toBeVisible();
  },
};
