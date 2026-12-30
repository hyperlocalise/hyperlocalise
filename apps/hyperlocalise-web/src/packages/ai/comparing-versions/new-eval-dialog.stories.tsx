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
import { expect, fn, screen, waitFor } from "storybook/test";

import {
  baselineVersion,
  candidateVersion,
  evalModels,
  testSet,
} from "./comparing-versions.fixture";
import { NewEvalDialog } from "./new-eval-dialog";

const meta = {
  title: "Packages/AI/Comparing versions/NewEvalDialog",
  component: NewEvalDialog,
  tags: ["autodocs"],
  parameters: { layout: "fullscreen" },
  args: {
    open: true,
    onClose: fn(),
    projects: [
      { id: testSet.projectId, name: "Website", targetLocales: ["de-DE", "fr-FR"] },
      { id: "project_app", name: "Mobile app", targetLocales: ["ja-JP"] },
    ],
    projectsFailed: false,
    testSets: [],
    versions: [],
    models: evalModels,
    startModels: { baseline: "openai/gpt-6-luna", candidate: "openai/gpt-6-astra" },
    languageName: (locale) =>
      ({ "de-DE": "German", "fr-FR": "French", "ja-JP": "Japanese" })[locale] ?? locale,
    onStart: fn(async () => {}),
  },
} satisfies Meta<typeof NewEvalDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const FirstEval: Story = {
  play: async ({ userEvent, args }) => {
    await userEvent.click(await screen.findByRole("button", { name: "Start eval" }));
    await expect(args.onStart).not.toHaveBeenCalled();

    // Its only language is chosen with it.
    await userEvent.click(screen.getByRole("button", { name: /^Project/ }));
    await userEvent.click(await screen.findByRole("option", { name: /Mobile app/ }));
    // Both models get the one prompt.
    await userEvent.type(screen.getByRole("textbox", { name: "Instructions" }), "Keep it short");
    await userEvent.click(screen.getByRole("button", { name: "Start eval" }));
    await waitFor(() =>
      expect(args.onStart).toHaveBeenCalledWith({
        testSet: {
          id: null,
          projectId: "project_app",
          languages: [
            { targetLocale: "ja-JP", name: expect.stringMatching(/^Mobile app, Japanese, /) },
          ],
          size: 300,
        },
        baseline: {
          id: null,
          name: "GPT-6 Luna, with instructions",
          model: "openai/gpt-6-luna",
          basePrompt: null,
          instructions: "Keep it short",
          exampleCount: 0,
        },
        candidate: {
          id: null,
          name: "GPT-6 Astra, with instructions",
          model: "openai/gpt-6-astra",
          basePrompt: null,
          instructions: "Keep it short",
          exampleCount: 0,
        },
      }),
    );
  },
};

export const SeveralLanguages: Story = {
  play: async ({ userEvent, args }) => {
    await userEvent.click(await screen.findByRole("button", { name: /^Project/ }));
    await userEvent.click(await screen.findByRole("option", { name: /Website/ }));
    await userEvent.click(await screen.findByRole("button", { name: /^Languages/ }));
    // The list stays open for the next one.
    await userEvent.click(await screen.findByRole("option", { name: /French/ }));
    await userEvent.click(await screen.findByRole("option", { name: /German/ }));
    await userEvent.keyboard("{Escape}");
    await expect(await screen.findByText("2 languages")).toBeInTheDocument();
    await expect(screen.getByText("About 2,400 AI calls")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Start eval" }));
    await waitFor(() =>
      expect(args.onStart).toHaveBeenCalledWith(
        expect.objectContaining({
          testSet: expect.objectContaining({
            languages: [
              expect.objectContaining({ targetLocale: "fr-FR" }),
              expect.objectContaining({ targetLocale: "de-DE" }),
            ],
          }),
        }),
      ),
    );
  },
};

export const ComparePrompts: Story = {
  args: { versions: [baselineVersion, candidateVersion] },
  play: async ({ userEvent, args }) => {
    await userEvent.click(await screen.findByRole("radio", { name: "Prompts" }));
    await userEvent.click(screen.getByRole("button", { name: /^Project/ }));
    await userEvent.click(await screen.findByRole("option", { name: /Mobile app/ }));
    await userEvent.click(screen.getByRole("button", { name: "Start eval" }));
    await expect(await screen.findByText(/Both prompts are the same/)).toBeInTheDocument();

    // An earlier prompt fills in the fields.
    await userEvent.click(screen.getAllByRole("combobox", { name: "Prompt" })[1]!);
    await userEvent.click(await screen.findByRole("option", { name: /Claude Sonnet 4.6/ }));
    await waitFor(() =>
      expect(screen.getAllByRole("textbox", { name: "Instructions" })[1]).toHaveValue(
        "Address the reader informally.",
      ),
    );
    await userEvent.click(screen.getByRole("button", { name: "Start eval" }));
    await waitFor(() =>
      expect(args.onStart).toHaveBeenCalledWith(
        expect.objectContaining({
          baseline: { id: baselineVersion.id },
          candidate: {
            id: null,
            name: "GPT-6 Luna, 3 examples, with instructions",
            model: "openai/gpt-6-luna",
            basePrompt: null,
            instructions: "Address the reader informally.",
            exampleCount: 3,
          },
        }),
      ),
    );
  },
};

export const WithEarlierEvals: Story = {
  args: { testSets: [testSet], versions: [baselineVersion] },
  play: async ({ userEvent }) => {
    await userEvent.click(await screen.findByRole("button", { name: /^Project/ }));
    await userEvent.click(await screen.findByRole("option", { name: /Website/ }));
    await userEvent.click(await screen.findByRole("combobox", { name: "Test set" }));
    await userEvent.click(await screen.findByRole("option", { name: /300 strings/ }));
    await expect(screen.getByText("About 1,200 AI calls")).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: /^Languages/ })).not.toBeInTheDocument(),
    );
  },
};

/** The workspace translates German with another model than our default. */
export const ModelInUse: Story = {
  args: {
    modelInUse: (locale) => (locale === "de-DE" ? "openai/gpt-6-astra" : undefined),
  },
  play: async ({ userEvent }) => {
    await userEvent.click(await screen.findByRole("button", { name: /^Project/ }));
    await userEvent.click(await screen.findByRole("option", { name: /Website/ }));
    await userEvent.click(await screen.findByRole("button", { name: /^Languages/ }));
    await userEvent.click(await screen.findByRole("option", { name: /German/ }));
    await waitFor(() =>
      expect(screen.getByRole("combobox", { name: /^Current/ })).toHaveTextContent("GPT-6 Astra"),
    );
    await expect(screen.getByRole("combobox", { name: /^New/ })).toHaveTextContent("GPT-6 Luna");
  },
};

/** The workspace translates with DeepL. An engine takes no prompt, so prompts start with our model. */
export const EngineInUse: Story = {
  args: {
    engines: [
      {
        key: "engines",
        label: "Translation engines",
        models: [{ key: "deepl/deepl", name: "DeepL", provider: "deepl", source: "byok" }],
      },
    ],
    modelInUse: () => "deepl/deepl",
  },
  play: async ({ userEvent }) => {
    await userEvent.click(await screen.findByRole("button", { name: /^Project/ }));
    await userEvent.click(await screen.findByRole("option", { name: /Mobile app/ }));
    await waitFor(() =>
      expect(screen.getByRole("combobox", { name: /^Current/ })).toHaveTextContent("DeepL"),
    );
    await expect(screen.getByText("Prompt of GPT-6 Astra")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("radio", { name: "Prompts" }));
    await waitFor(() =>
      expect(screen.getByRole("combobox", { name: /^Model/ })).toHaveTextContent("GPT-6 Luna"),
    );
  },
};

export const SameModel: Story = {
  args: { startModels: { baseline: "openai/gpt-6-luna", candidate: "openai/gpt-6-luna" } },
  play: async ({ userEvent }) => {
    await userEvent.click(await screen.findByRole("button", { name: "Start eval" }));
    await expect(await screen.findByText("Choose two different models.")).toBeInTheDocument();
  },
};

export const NotStarted: Story = {
  args: {
    onStart: fn(async () => {
      throw new Error("People must have approved at least 30 different strings in this language");
    }),
  },
  play: async ({ userEvent }) => {
    await userEvent.click(await screen.findByRole("button", { name: /^Project/ }));
    await userEvent.click(await screen.findByRole("option", { name: /Mobile app/ }));
    await userEvent.click(screen.getByRole("button", { name: "Start eval" }));
    await expect(await screen.findByText("Couldn't start the eval")).toBeInTheDocument();
    await expect(screen.getByText(/at least 30 different strings/)).toBeInTheDocument();
  },
};
