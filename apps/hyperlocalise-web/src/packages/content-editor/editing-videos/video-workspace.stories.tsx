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
import { sampleAiCost } from "@/components/ui/ai-cost.fixture";
import { expect, fireEvent, fn, userEvent, waitFor } from "storybook/test";

import { SampleLanguages } from "@/packages/content-editor/arranging-pictures/picture-languages.fixture";
import {
  EMPTY_VIDEO_REFINEMENTS,
  type VideoRefinements,
} from "@/lib/projects/files/video-refinements";

import {
  VideoRefinementsConflictError,
  type VideoRefinementRequests,
} from "./video-refinement-requests";
import {
  crowdedVideoRefinements,
  SAMPLE_VIDEO_DE,
  SAMPLE_VIDEO_EN,
  sampleVideoRefinements,
  worstVideoRefinements,
} from "./video-samples.fixture";
import { ContentEditorVideoWorkspace } from "./video-workspace";

const REVISION = "00000000-0000-4000-8000-000000000001";

function keeps(refinements: VideoRefinements, change: Partial<VideoRefinementRequests> = {}) {
  const requests: VideoRefinementRequests = {
    load: async () => ({ revision: REVISION, refinements }),
    save: async (saved) => ({ ...saved, revision: crypto.randomUUID() }),
    ...change,
  };
  return () => requests;
}

/** The choices of the `refinementRequestsFor` control, to look at the same screen with other texts. */
const TEXTS = {
  "Demo data": keeps(sampleVideoRefinements),
  "Worst case": keeps(worstVideoRefinements),
  "One text": keeps({
    ...sampleVideoRefinements,
    elements: sampleVideoRefinements.elements.slice(0, 1),
  }),
  "No text": keeps(EMPTY_VIDEO_REFINEMENTS),
  "20 texts": keeps(crowdedVideoRefinements),
};

const findsText = async ({ timestamp }: { timestamp: number }) => ({
  timestamp,
  regions: [
    {
      id: "found",
      text: "NORTHWIND",
      bounds: { x: 0.055, y: 0.12, width: 0.2, height: 0.08 },
      translations: {},
    },
  ],
});

const meta = {
  title: "Packages/Content editor/Editing videos/Video Workspace",
  component: ContentEditorVideoWorkspace,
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
    refinementRequestsFor: {
      control: { type: "inline-radio" },
      options: Object.keys(TEXTS),
      mapping: TEXTS,
    },
  },
  args: {
    sourceSrc: SAMPLE_VIDEO_EN,
    targetSrc: SAMPLE_VIDEO_DE,
    sourceLocale: "en",
    targetLocale: "de",
    sourcePaneVisible: false,
    canEdit: true,
    isBusy: false,
    isLoading: false,
    actions: null,
    onDirtyChange: fn(),
    onRegenerate: fn(async () => {}),
    findFrameTextFor: () => findsText,
    refinementRequestsFor: TEXTS["Demo data"],
  },
} satisfies Meta<typeof ContentEditorVideoWorkspace>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Every language with its own small picture. The original opens on the same stage. */
export const WithLanguages: Story = {
  args: {
    languages: (stage) => (
      <SampleLanguages
        {...stage}
        kind="video"
        sourceSrc={SAMPLE_VIDEO_EN}
        targetSrc={SAMPLE_VIDEO_DE}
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

/** The same line as for images. The agent's words change the draft, never the video itself. */
export const AskTheAgent: Story = {
  render: function AskTheAgentStory(args) {
    const agent = useSampleAgent([
      { answer: "I made text 2 shorter.", words: { 2: "Geschenke, die bleiben" } },
      { problem: "Couldn't finish the reply. Send your message again." },
    ]);
    return <ContentEditorVideoWorkspace {...args} agent={agent} />;
  },
  play: async ({ canvas }) => {
    const ask = await canvas.findByRole("textbox", { name: "Ask the agent to change the words" });
    const field = await canvas.findByRole("textbox", { name: "Exact replacement 2 (de)" });
    const before = (field as HTMLTextAreaElement).value;
    await userEvent.type(ask, "Shorter{Enter}");
    await canvas.findByText("I made text 2 shorter.");
    await waitFor(() => expect(field).toHaveValue("Geschenke, die bleiben"));
    await userEvent.click(canvas.getByRole("button", { name: "Undo, text 2" }));
    await expect(field).toHaveValue(before);

    await userEvent.type(ask, "Again{Enter}");
    await expect(await canvas.findByText(/^Couldn't finish the reply/)).toBeVisible();
  },
};

/** A text goes to its moment, where its frame has the same number, and back again with Escape. */
export const FramesAndMarks: Story = {
  play: async ({ canvas }) => {
    const mark = await canvas.findByRole("button", {
      name: "Texts 3–4, at 0:06.0: Needs update",
    });
    await userEvent.click(mark);
    const third = canvas.getByRole("textbox", { name: "Exact replacement 3 (de)" });
    await expect(third).toHaveFocus();
    await expect(canvas.getByRole("slider", { name: "Video playhead" })).toHaveValue("6");
    await userEvent.keyboard("{Enter}");
    await expect(canvas.getByRole("textbox", { name: "Exact replacement 4 (de)" })).toHaveFocus();
    await userEvent.keyboard("{Escape}");
    const frame = canvas.getByRole("button", { name: "Select text layer 4: Needs update" });
    await expect(frame).toHaveFocus();
    await expect(frame).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(canvas.getByRole("button", { name: "Go to text 5, at 0:10.0" }));
    await expect(
      canvas.queryByRole("button", { name: "Select text layer 4: Needs update" }),
    ).toBeNull();
    await expect(canvas.getByRole("button", { name: /^Select text layer 5/ })).toBeVisible();
  },
};

/** A change is saved, and needs an update until a new version is made with it. */
export const SaveAndGenerate: Story = {
  play: async ({ canvas }) => {
    const second = await canvas.findByRole("textbox", { name: "Exact replacement 2 (de)" });
    const save = canvas.getByRole("button", { name: "Save" });
    await expect(save).toBeDisabled();
    await expect(canvas.getByText("1 needs update")).toBeVisible();
    await userEvent.clear(second);
    await userEvent.type(second, "Geschenke fürs Leben");
    await expect(canvas.getByText("2 need update")).toBeVisible();
    await userEvent.click(save);
    await waitFor(() => expect(save).toBeDisabled());
    await expect(canvas.getByText(/^Saved, but not in the video yet/)).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Update video" }));
    await waitFor(() => expect(canvas.queryByText(/need update/)).toBeNull());
    // Nothing is waiting any more, so making it again is not the next step.
    await expect(canvas.getByRole("button", { name: "Regenerate video" })).toBeVisible();
  },
};

/** A removed text leaves an Undo in its place. */
export const RemoveAndUndo: Story = {
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Remove text 2" }));
    await expect(canvas.queryByDisplayValue("Gifts that go the distance")).toBeNull();
    await userEvent.click(canvas.getByRole("button", { name: "Undo" }));
    await expect(canvas.getByRole("textbox", { name: "Source text 2" })).toHaveValue(
      "Gifts that go the distance",
    );
  },
};

/** Holding S puts the original in the place of the translated video. */
export const HoldToCompare: Story = {
  tags: ["!autodocs"],
  play: async ({ canvas }) => {
    await canvas.findByRole("textbox", { name: "Exact replacement 2 (de)" });
    const original = () => canvas.queryByRole("region", { name: "Original" });
    const user = userEvent.setup();
    await expect(original()).toBeNull();
    await user.keyboard("{s>}");
    await expect(original()).toBeVisible();
    await user.keyboard("{/s}");
    await expect(original()).toBeNull();
  },
};

/** The other language comes at the same moment. */
export const SwitchLanguage: Story = {
  tags: ["!autodocs"],
  play: async ({ canvas }) => {
    const playhead = canvas.getByRole("slider", { name: "Video playhead" });
    await waitFor(() => expect(playhead).toBeEnabled(), { timeout: 5000 });
    await fireEvent.change(playhead, { target: { value: "6" } });
    await userEvent.click(canvas.getByRole("radio", { name: "English" }));
    await expect(canvas.getByRole("region", { name: "Original" })).toBeVisible();
    await expect(canvas.queryByRole("region", { name: "Localised" })).toBeNull();
    await expect(playhead).toHaveValue("6");
  },
};

/**
 * Long, tiny, overlapping, unreadable and right to left texts. The `refinementRequestsFor` control
 * switches between the demo data, this, one text, no text and 20 texts.
 */
export const WorstCase: Story = { args: { refinementRequestsFor: TEXTS["Worst case"] } };

/** The most texts a video can have, close together. The list scrolls and the video stays in view. */
export const TwentyTexts: Story = { args: { refinementRequestsFor: TEXTS["20 texts"] } };

export const SideBySide: Story = { args: { sourcePaneVisible: true } };

export const NotTranslated: Story = {
  args: { targetSrc: null, refinementRequestsFor: TEXTS["No text"] },
};

/** The text found in a frame is saved at once, because finding it uses AI credit. */
export const FindsText: Story = {
  args: { refinementRequestsFor: TEXTS["No text"] },
  play: async ({ canvas }) => {
    const find = await canvas.findByRole("button", { name: "Extract text at playhead" });
    await waitFor(() => expect(find).toBeEnabled(), { timeout: 5000 });
    await userEvent.click(find);
    const slow = { timeout: 5000 };
    await expect(await canvas.findByDisplayValue("NORTHWIND", {}, slow)).toBeVisible();
    await waitFor(() => expect(canvas.getByRole("button", { name: "Save" })).toBeDisabled());
    await waitFor(() => expect(find).toBeEnabled(), slow);
    await userEvent.click(find);
    await expect(await canvas.findByText(/is in the list already/, {}, slow)).toBeVisible();
  },
};

/** Someone else saved first. */
export const Conflict: Story = {
  args: {
    refinementRequestsFor: keeps(sampleVideoRefinements, {
      save: () => Promise.reject(new VideoRefinementsConflictError()),
    }),
  },
  play: async ({ canvas }) => {
    await userEvent.type(
      await canvas.findByRole("textbox", { name: "Exact replacement 2 (de)" }),
      "!",
    );
    await userEvent.click(canvas.getByRole("button", { name: "Save" }));
    await expect(await canvas.findByRole("alert")).toHaveTextContent("someone else changed");
    await userEvent.click(canvas.getByRole("button", { name: "Load their version" }));
    await expect(
      await canvas.findByRole("textbox", { name: "Exact replacement 2 (de)" }),
    ).toHaveValue("Geschenke mit Ausdauer");
  },
};

export const LoadFailed: Story = {
  args: {
    refinementRequestsFor: keeps(sampleVideoRefinements, {
      load: () => Promise.reject(new Error("load")),
    }),
  },
};

export const ReadOnly: Story = { args: { canEdit: false } };

export const Sound: Story = {
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole("tab", { name: "Sound" }));
    await expect(canvas.getByLabelText("Voice & pacing")).toHaveValue("Warm and unhurried");
  },
};

/** Making a video starts straight away, so its cost is above the button. */
export const WithCost: Story = { args: { aiCost: sampleAiCost(2.4) } };

export const CostsMoreThanIsLeft: Story = {
  args: { aiCost: sampleAiCost(2.4, 0.9) },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("button", { name: "Start anyway" })).toBeInTheDocument();
  },
};

export const NoCreditLeft: Story = {
  args: { aiCost: sampleAiCost(2.4, 0) },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("link", { name: "Change plan" })).toBeInTheDocument();
  },
};
