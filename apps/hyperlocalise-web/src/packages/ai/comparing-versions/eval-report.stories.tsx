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
    backLink: <a href="#evals" />,
    reviewLink: <a href="#review" />,
    children: (
      <EvalStrings
        results={stringResults}
        testSet={testSet}
        error={false}
        onRetry={fn()}
        filter="all"
        onFilterChange={fn()}
        loadingMore={false}
      />
    ),
  },
} satisfies Meta<typeof EvalReport>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Claude Sonnet 4.6, 3 examples is better")).toBeInTheDocument();
    await expect(canvas.getByText(/compare 38 more strings yourself/)).toBeInTheDocument();
    await expect(canvas.getByRole("link", { name: "Compare them yourself" })).toBeInTheDocument();
  },
};

export const JudgeTrusted: Story = {
  args: { loaded: report({}, { status: "trusted", choices: 54, agreement: 0.81 }) },
};

export const JudgeNotTrusted: Story = {
  args: { loaded: report({}, { status: "not_trusted", choices: 54, agreement: 0.52 }) },
  play: async ({ canvas }) => {
    await expect(canvas.getByText(/Don't rely on this result/)).toBeInTheDocument();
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

export const Loading: Story = { args: { loaded: undefined, children: null } };

export const NotLoaded: Story = {
  args: { loaded: undefined, error: true, children: null },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("heading", { level: 1, name: "Couldn't load this eval" }),
    ).toBeInTheDocument();
  },
};
