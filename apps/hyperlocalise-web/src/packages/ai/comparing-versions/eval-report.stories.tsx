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

import {
  betterSummary,
  namedRun,
  stringResults,
  testSet,
  unchecked,
} from "./comparing-versions.fixture";
import type { EvalVersionSummary } from "./eval";
import { EvalReport } from "./eval-report";
import { EvalStrings } from "./eval-strings";

const report = (
  changes: Parameters<typeof namedRun>[0] = {},
  judgeCheck: Partial<typeof unchecked> = {},
) => ({ ...namedRun(changes), judgeCheck: { ...unchecked, ...judgeCheck } });

const meta = {
  title: "Packages/AI/Comparing versions/EvalReport",
  component: EvalReport,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
  args: {
    loaded: report(),
    error: false,
    onRetry: fn(),
    onCancel: fn(async () => {}),
    formatModel: (model) => model,
    reviewLink: <a href="#review" />,
    reviewUrl: "https://app.example.com/org/acme/evals/1/review",
    winner: {
      status: "ready",
      company: "Anthropic",
      onUse: fn(async () => {}),
      settingsLink: <a href="#settings" />,
    },
    children: (
      <EvalStrings
        results={stringResults}
        testSet={testSet}
        error={false}
        onRetry={fn()}
        filter="all"
        onFilterChange={fn()}
        loadingMore={false}
        onExport={fn(async () => {})}
      />
    ),
  },
} satisfies Meta<typeof EvalReport>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas, args, userEvent }) => {
    await expect(canvas.getByText("Claude Sonnet 4.6, 3 examples is better")).toBeInTheDocument();
    await expect(canvas.getByText(/compare 38 more strings/)).toBeInTheDocument();
    await expect(canvas.getByRole("link", { name: "Compare them yourself" })).toBeInTheDocument();
    await expect(
      canvas.getByRole("button", { name: "Copy link for reviewers" }),
    ).toBeInTheDocument();
    await expect(canvas.getByText(/2 people took part/)).toBeInTheDocument();
    await userEvent.click(canvas.getByRole("button", { name: "Use this model" }));
    await expect(args.winner?.onUse).toHaveBeenCalledOnce();
    await expect(canvas.getByText(/Based on 214 strings/)).toBeInTheDocument();
    await expect(canvas.getByText(/AI draft, approved without changes/)).toBeInTheDocument();
    await expect(canvas.getByRole("row", { name: /^Editing effort/ })).toHaveTextContent(
      /31%.*18%/,
    );
    await expect(canvas.getByText("121 of 214")).toBeInTheDocument();
    await expect(canvas.getByRole("row", { name: /^Cost of 1,000 words/ })).toHaveTextContent(
      /0\.084.*Not known until you translate files/,
    );
    await expect(canvas.getByRole("row", { name: /^Why it lost/ })).toHaveTextContent(
      /Terminology: 48.*Style: 39.*Style: 31/,
    );
  },
};

/** Started with others, and its turn hasn't come. */
export const Waiting: Story = {
  args: {
    loaded: report({ status: "preparing", waiting: true, summary: null, chunksSettled: 0 }),
    languagesLink: <a href="#languages" />,
    children: null,
  },
  play: async ({ canvas }) => {
    await expect(canvas.getAllByText("Waiting for another eval to end")[0]).toBeInTheDocument();
    await expect(canvas.getByRole("link", { name: "All languages" })).toBeInTheDocument();
  },
};

export const JudgeTrusted: Story = {
  args: { loaded: report({}, { status: "trusted", choices: 54, agreement: 0.81 }) },
};

export const JudgeNotTrusted: Story = {
  args: { loaded: report({}, { status: "not_trusted", choices: 54, agreement: 0.52 }) },
  play: async ({ canvas }) => {
    await expect(canvas.getByText(/Don't rely on this result/)).toBeInTheDocument();
    await expect(canvas.queryByRole("button", { name: "Use this model" })).not.toBeInTheDocument();
  },
};

export const WonButBrokeMore: Story = {
  args: {
    loaded: report({
      summary: {
        ...betterSummary,
        outcome: "no_clear_difference",
        candidate: { ...betterSummary.candidate, broken: 21 },
      },
    }),
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText(/it also broke more strings/)).toBeInTheDocument();
  },
};

export const TooFew: Story = {
  args: {
    loaded: report({
      summary: {
        ...betterSummary,
        outcome: "too_few",
        baseline: { ...betterSummary.baseline, wins: 4 },
        candidate: { ...betterSummary.candidate, wins: 7 },
      },
    }),
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText(/Only 11 strings/)).toBeInTheDocument();
  },
};

/** Most strings failed, so more strings or other versions wouldn't help. */
export const StringsMissing: Story = {
  args: {
    loaded: report({ summary: { ...betterSummary, outcome: "too_few", compared: 180 } }),
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText(/Only 180 of 300 strings could be compared/)).toBeInTheDocument();
  },
};

/** The judge named so few winners that people can't check it on them. */
export const JudgeCannotBeChecked: Story = {
  args: {
    loaded: report(
      { summary: { ...betterSummary, references: 0 } },
      { choices: 0, choicesNeeded: 20, possible: false },
    ),
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText(/too few strings to check/)).toBeInTheDocument();
    await expect(canvas.queryByRole("meter")).not.toBeInTheDocument();
    await expect(canvas.getAllByText("Not measured")).toHaveLength(4);
  },
};

const withoutNewFigures = (summary: EvalVersionSummary): EvalVersionSummary => ({
  ...summary,
  editEffort: undefined,
  unedited: undefined,
  problems: undefined,
});

/** An eval from before the editing effort and the reasons were measured. */
export const OlderEval: Story = {
  args: {
    loaded: report({
      summary: {
        ...betterSummary,
        references: undefined,
        baseline: withoutNewFigures(betterSummary.baseline),
        candidate: withoutNewFigures(betterSummary.candidate),
      },
    }),
  },
  play: async ({ canvas }) => {
    await expect(canvas.queryByText(/translated or edited/)).not.toBeInTheDocument();
    await expect(canvas.getByText("84%")).toBeInTheDocument();
  },
};

export const Running: Story = {
  args: {
    loaded: report({ status: "running", summary: null, chunksSettled: 5 }),
    onCancel: fn(async () => {
      throw new Error("This eval has already ended");
    }),
    children: null,
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Stop" }));
    await expect(await canvas.findByText("Couldn't cancel the eval")).toBeInTheDocument();
    await expect(canvas.getByText("This eval has already ended")).toBeInTheDocument();
  },
};

export const Failed: Story = {
  args: {
    loaded: report({ status: "failed", summary: null, failureCode: "call_limit_reached" }),
    children: null,
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("This eval failed")).toBeInTheDocument();
    await expect(canvas.getByText(/more AI calls than it was allowed/)).toBeInTheDocument();
  },
};

/** The workspace removed its key for DeepL before the eval began. */
export const EngineUnavailable: Story = {
  args: {
    loaded: report({ status: "failed", failureCode: "engine_unavailable", summary: null }),
    children: null,
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText(/can't use this translation engine/)).toBeInTheDocument();
  },
};

export const Loading: Story = { args: { loaded: undefined, children: null } };

export const NotLoaded: Story = {
  args: { loaded: undefined, error: true, children: null },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("heading", { level: 1, name: "Couldn't load this eval" }),
    ).toBeInTheDocument();
  },
};
