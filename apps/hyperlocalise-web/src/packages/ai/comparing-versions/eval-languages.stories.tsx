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
import { expect, fn } from "storybook/test";

import { betterSummary, namedRun, testSet, unchecked } from "./comparing-versions.fixture";
import type { EvalRun } from "./eval";
import { EvalLanguages } from "./eval-languages";

const evalIn = (targetLocale: string, changes: Partial<EvalRun> = {}) => ({
  ...namedRun({ id: targetLocale, ...changes }),
  testSet: { ...testSet, targetLocale },
  judgeCheck: unchecked,
});
const german = evalIn("de-DE");
const french = evalIn("fr-FR", {
  summary: {
    ...betterSummary,
    outcome: "no_clear_difference",
    candidate: { ...betterSummary.candidate, wins: 71 },
  },
});
const notTrusted = {
  ...evalIn("it-IT"),
  judgeCheck: { ...unchecked, status: "not_trusted" as const },
};

const meta = {
  title: "Packages/AI/Comparing versions/EvalLanguages",
  component: EvalLanguages,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
  args: {
    loaded: {
      evals: [
        german,
        french,
        notTrusted,
        evalIn("es-ES", { status: "running", summary: null }),
        evalIn("ja-JP", { status: "preparing", summary: null, waiting: true }),
      ],
      skippedLocales: ["ko-KR"],
    },
    error: false,
    onRetry: fn(),
    onCancel: fn(async () => {}),
    languageName: (locale) =>
      ({
        "de-DE": "German",
        "fr-FR": "French",
        "it-IT": "Italian",
        "es-ES": "Spanish",
        "ja-JP": "Japanese",
        "ko-KR": "Korean",
      })[locale] ?? locale,
    renderLink: ({ run }, name) => <a href={`#${run.id}`}>{name}</a>,
  },
} satisfies Meta<typeof EvalLanguages>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas, userEvent, args }) => {
    // A result that people don't trust doesn't count.
    await expect(canvas.getByText(/is better in 1 of 3 languages/)).toBeInTheDocument();
    await expect(canvas.getByText(/2 languages are still at work/)).toBeInTheDocument();
    await expect(canvas.getByText("Waiting")).toBeInTheDocument();
    await expect(canvas.getByText("Not compared: Korean")).toBeInTheDocument();
    await expect(canvas.getByRole("link", { name: /German/ })).toHaveAttribute("href", "#de-DE");
    await userEvent.click(canvas.getByRole("button", { name: "Cancel all" }));
    await expect(args.onCancel).toHaveBeenCalledOnce();
  },
};

export const Done: Story = {
  args: { loaded: { evals: [german, french], skippedLocales: [] } },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole("button", { name: "Cancel all" })).not.toBeInTheDocument();
  },
};

export const NoResultYet: Story = {
  args: {
    loaded: {
      evals: [evalIn("de-DE", { status: "preparing", summary: null })],
      skippedLocales: [],
    },
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("No results yet")).toBeInTheDocument();
  },
};

export const Loading: Story = { args: { loaded: undefined } };

export const NotLoaded: Story = { args: { loaded: undefined, error: true } };
