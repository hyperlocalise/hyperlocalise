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
import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn } from "storybook/test";

import { FailureNotice } from "@/components/ui/failure-notice";

import { DictionaryWordForm } from "./dictionary-word-form";

const meta = {
  title: "Packages/Dictionaries/Adding words/Word form",
  component: DictionaryWordForm,
  args: { word: "", onWordChange: fn(), pending: false, onAdd: fn() },
  // The app keeps what people type, so the story does too.
  render: function WordFormStory(args) {
    const [word, setWord] = useState(args.word);
    return <DictionaryWordForm {...args} word={word} onWordChange={setWord} />;
  },
} satisfies Meta<typeof DictionaryWordForm>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await expect(canvas.getByRole("button", { name: "Add word" })).toBeDisabled();
    await userEvent.type(canvas.getByLabelText("Word or phrase"), "  Hyper  Localise {Enter}");
    await expect(args.onAdd).toHaveBeenCalledWith("Hyper Localise");
  },
};

/** The reason shows while people type, before they press the button. */
export const NotAllowed: Story = {
  args: { word: "hello!" },
  play: async ({ canvas }) => {
    await expect(canvas.getByLabelText("Word or phrase")).toBeInvalid();
    await expect(canvas.getByRole("button", { name: "Add word" })).toBeDisabled();
  },
};

export const TooLong: Story = { args: { word: "Donaudampfschifffahrt".repeat(4) } };

export const NotAdded: Story = {
  args: {
    word: "Harmonia",
    failure: (
      <FailureNotice
        title="Couldn't add that word"
        reason="This dictionary already has 20,000 words."
        onDismiss={fn()}
      />
    ),
  },
};
