import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fireEvent } from "storybook/test";

import type { SoundPeaks } from "@/lib/primitives/media/sound-peaks";

import { Box } from "./layout/box";
import { Rows } from "./layout/rows";
import { SoundWave } from "./sound-wave";

/** Speech as it looks in a wave: syllables, and silence between the sentences. */
function speech(duration: number, sentences: readonly (readonly [number, number])[]): SoundPeaks {
  const peaks = Array.from({ length: duration * 50 }, (_, index) => {
    const time = index / 50;
    if (!sentences.some(([start, end]) => time >= start && time < end)) return 0;
    return 0.1 + 0.9 * Math.abs(Math.sin(time * 9.4)) * (0.55 + 0.45 * Math.sin(time * 2.3 + 1));
  });
  return { peaks, duration };
}

const ORIGINAL = speech(12, [
  [0.6, 5],
  [6.1, 11],
]);
const TRANSLATION = speech(12, [
  [0.6, 5.3],
  [6.1, 11.6],
]);

const meta = {
  title: "UI/Sound Wave",
  component: SoundWave,
  tags: ["autodocs"],
  args: {
    original: ORIGINAL,
    translation: TRANSLATION,
    duration: 12,
    heard: "translation",
    speaker: "blue",
    size: "large",
    time: 4.2,
  },
  argTypes: { original: { control: false }, translation: { control: false } },
  decorators: [
    (Story) => (
      <Box maxWidth="form">
        <Story />
      </Box>
    ),
  ],
} satisfies Meta<typeof SoundWave>;

export default meta;
type Story = StoryObj<typeof SoundWave>;

/** The original is above the line and the translation below it, at the same moment. */
export const Default: Story = {};

/** People hear one of them. The other is pale. */
export const HearsTheOriginal: Story = { args: { heard: "original" } };

/** Amber is what is still heard once the original has ended. Say how much in words beside it. */
export const TooLong: Story = {
  args: {
    duration: 15,
    translation: speech(15, [
      [0.6, 6.4],
      [7, 14.2],
    ]),
  },
};

/** A sound on its own is on both sides of the line. */
export const OneSound: Story = { args: { original: undefined, size: "medium" } };

/** `large` below a video, `medium` in a row and `small` in a chat. */
export const Sizes: Story = {
  render: (args) => (
    <Rows spacing="3u">
      <SoundWave {...args} size="large" />
      <SoundWave {...args} size="medium" />
      <SoundWave {...args} size="small" original={undefined} />
    </Rows>
  ),
};

/** Each speaker has one color, in the order of the charts. */
export const Speakers: Story = {
  render: (args) => (
    <Rows spacing="2u">
      {(["blue", "teal", "purple", "pink", "brown"] as const).map((speaker) => (
        <SoundWave key={speaker} {...args} size="medium" speaker={speaker} />
      ))}
    </Rows>
  ),
};

/** While the file is read, and when there is nothing to draw. */
export const WithoutSound: Story = { args: { original: "loading", translation: "none" } };

/** With `onSeek` it is a slider: click, drag or use the arrow keys. */
export const Seek: Story = {
  render: function Render(args) {
    const [time, setTime] = useState(4.2);
    return <SoundWave {...args} time={time} label="Playhead" onSeek={setTime} />;
  },
  play: async ({ canvas }) => {
    const slider = canvas.getByRole("slider", { name: "Playhead" });
    await expect(slider).toHaveAttribute("aria-valuetext", "0:04.2");
    await fireEvent.change(slider, { target: { value: "9" } });
    await expect(slider).toHaveAttribute("aria-valuetext", "0:09.0");
  },
};
