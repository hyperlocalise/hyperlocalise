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
import { expect, fn, userEvent, waitFor } from "storybook/test";

import { Rows } from "@/components/ui/layout/rows";
import { ContentEditorEditorTargetSection } from "@/packages/content-editor/editing-one-string/translation-section";
import { ContentEditorStringFailure } from "@/packages/content-editor/showing-failures/failure-notices";
import {
  ContentEditorFailures,
  ContentEditorFailuresContext,
} from "@/packages/content-editor/showing-failures/failures";
import type { ContentEditorSegment } from "@/packages/strings/describing-strings/string-types";

import { DictationContext, type DictationRequest, type Transcribe } from "./dictation";
import { replaceMicrophone, type Microphone } from "./microphone.fixture";

const segment: ContentEditorSegment = {
  id: "cart-add",
  index: 1,
  key: "cart.add",
  sourceText: "Add to cart",
  targetText: "",
  sourceLocale: "en-US",
  targetLocale: "fr-FR",
  status: "pending",
  sourcePath: "locales/en.json",
};

type Args = { microphone: Microphone; targetText: string; transcribe: Transcribe };

function Dictating({ targetText, transcribe }: Args) {
  const [failures] = useState(() => new ContentEditorFailures());
  const [text, setText] = useState(targetText);
  return (
    <ContentEditorFailuresContext value={failures}>
      <DictationContext value={transcribe}>
        <Rows spacing="2u">
          <ContentEditorEditorTargetSection
            segment={{ ...segment, targetText: text }}
            canEditTarget
            onTargetChange={setText}
            onCopySource={() => setText(segment.sourceText)}
            onClearTarget={() => setText("")}
          />
          <ContentEditorStringFailure segmentId={segment.id} targetLocale="fr-FR" />
        </Rows>
      </DictationContext>
    </ContentEditorFailuresContext>
  );
}

const meta = {
  title: "Packages/Content editor/Dictating translations",
  component: Dictating,
  beforeEach: ({ args }) => replaceMicrophone(args.microphone ?? "sound"),
  args: {
    microphone: "sound",
    targetText: "",
    transcribe: fn(async (_request: DictationRequest) => "Ajouter au panier."),
  },
} satisfies Meta<typeof Dictating>;

export default meta;
type Story = StoryObj<typeof meta>;

const wait = (milliseconds: number) => new Promise((resolve) => setTimeout(resolve, milliseconds));

export const Default: Story = {
  play: async ({ canvas, args }) => {
    await userEvent.click(canvas.getByRole("button", { name: /^Dictate/ }));
    const stop = await canvas.findByRole("button", { name: /^Stop dictating/ });
    await wait(1_200);
    await userEvent.click(stop);

    const field = canvas.getByRole("textbox");
    await waitFor(() => expect(field).toHaveTextContent(/^Ajouter au panier$/));
    await expect(field).toHaveFocus();

    // What the server takes: 16-bit mono WAV at 16 kHz.
    const { audio, targetLocale } = (args.transcribe as ReturnType<typeof fn>).mock.calls[0]![0];
    const wav = new DataView(await audio.arrayBuffer());
    await expect(targetLocale).toBe("fr-FR");
    await expect(wav.getUint32(24, true)).toBe(16_000);
    await expect(wav.getUint32(40, true)).toBe(wav.byteLength - 44);
    await expect((wav.byteLength - 44) / 32_000).toBeGreaterThan(0.8);
    await expect((wav.byteLength - 44) / 32_000).toBeLessThan(3);
  },
};

export const Recording: Story = {
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: /^Dictate/ }));
    await expect(await canvas.findByRole("button", { name: /^Stop dictating/ })).toBeVisible();
    await expect(await canvas.findByText("0:01", {}, { timeout: 3_000 })).toBeVisible();
  },
};

/** What was said goes where the cursor is. */
export const InTheMiddle: Story = {
  args: { targetText: "Ajouter maintenant", transcribe: fn(async () => "Au panier.") },
  play: async ({ canvas }) => {
    const field = canvas.getByRole("textbox");
    await userEvent.click(field);
    getSelection()!.collapse(field.querySelector("p")!.firstChild, "Ajouter".length);
    await wait(50);
    await userEvent.keyboard("{Alt>}{Shift>}d{/Shift}{/Alt}");
    await canvas.findByRole("button", { name: /^Stop dictating/ });
    await wait(600);
    await userEvent.keyboard("{Alt>}{Shift>}d{/Shift}{/Alt}");
    await waitFor(() =>
      expect(canvas.getByRole("textbox")).toHaveTextContent(/^Ajouter Au panier maintenant$/),
    );
  },
};

/** Escape throws the recording away. */
export const Cancelled: Story = {
  play: async ({ canvas, args }) => {
    await userEvent.click(canvas.getByRole("button", { name: /^Dictate/ }));
    await canvas.findByRole("button", { name: /^Stop dictating/ });
    await wait(400);
    await userEvent.keyboard("{Escape}");
    await expect(await canvas.findByRole("button", { name: /^Dictate/ })).toBeEnabled();
    await wait(200);
    await expect(args.transcribe).not.toHaveBeenCalled();
    await expect(canvas.getByRole("textbox")).toHaveTextContent("");
  },
};

/** Silence never reaches the speech model, which would make words up. */
export const NothingHeard: Story = {
  args: { microphone: "silence" },
  play: async ({ canvas, args }) => {
    await userEvent.click(canvas.getByRole("button", { name: /^Dictate/ }));
    const stop = await canvas.findByRole("button", { name: /^Stop dictating/ });
    await wait(600);
    await userEvent.click(stop);
    await expect(await canvas.findByText("Couldn't hear anything")).toBeVisible();
    await expect(args.transcribe).not.toHaveBeenCalled();
  },
};

export const MicrophoneRefused: Story = {
  args: { microphone: "refused" },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: /^Dictate/ }));
    await expect(await canvas.findByText("Couldn't use your microphone")).toBeVisible();
    await expect(canvas.getByText(/^Allow the microphone for this site/)).toBeVisible();
  },
};

function failsOnce(): Transcribe {
  let isBusy = true;
  return async () => {
    if (!isBusy) return "Ajouter au panier.";
    isBusy = false;
    throw new Error("The speech service didn't answer. Try again in a few minutes.");
  };
}

/** Try again sends the same recording, so nobody has to say it twice. */
export const Failed: Story = {
  args: {
    transcribe: fn(failsOnce()),
  },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: /^Dictate/ }));
    const stop = await canvas.findByRole("button", { name: /^Stop dictating/ });
    await wait(600);
    await userEvent.click(stop);
    await expect(await canvas.findByText("Couldn't write down what you said")).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Try again" }));
    await waitFor(() =>
      expect(canvas.getByRole("textbox")).toHaveTextContent(/^Ajouter au panier$/),
    );
    await expect(canvas.queryByText("Couldn't write down what you said")).not.toBeInTheDocument();
  },
};
