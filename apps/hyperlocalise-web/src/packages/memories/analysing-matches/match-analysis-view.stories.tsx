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
import { expect, fn, screen } from "storybook/test";

import type { MatchBucket } from "@/packages/reports/measuring-work/match-bands";

import type { FileMatchAnalysis } from "./match-analysis";
import { MatchAnalysis, MatchAnalysisMessage } from "./match-analysis-view";

function analysis(
  targetLocale: string,
  bands: [bucket: MatchBucket, segments: number, words: number][],
): FileMatchAnalysis {
  return {
    targetLocale,
    segments: bands.reduce((sum, [, segments]) => sum + segments, 0),
    words: bands.reduce((sum, [, , words]) => sum + words, 0),
    bands: bands.map(([bucket, segments, words]) => ({ bucket, segments, words })),
    memories: [
      { id: "memory-ui", name: "Product UI", matchPenalty: 0 },
      { id: "memory-marketing", name: "Marketing", matchPenalty: 5 },
    ],
  };
}

const french = analysis("fr-FR", [
  ["repetition", 60, 420],
  ["101", 520, 3980],
  ["100", 310, 2210],
  ["95-99", 140, 1330],
  ["85-94", 210, 1890],
  ["75-84", 120, 1140],
  ["50-74", 90, 850],
  ["new", 390, 2380],
]);

const meta = {
  title: "Packages/Memories/Analysing matches/Match analysis",
  component: MatchAnalysis,
  args: {
    memoryId: "memory-ui",
    projects: [
      { id: "website", name: "Product website", targetLocales: ["fr-FR", "de-DE", "ja-JP"] },
      { id: "app", name: "Mobile app", targetLocales: [] },
    ],
    projectId: "website",
    files: { paths: ["src/dashboard.json", "src/settings.json"], isFailed: false },
    sourcePath: "src/dashboard.json",
    languages: [
      { locale: "fr-FR", status: "done", analysis: french },
      { locale: "de-DE", status: "failed", failure: "unavailable" },
      { locale: "ja-JP", status: "running" },
    ],
    onProjectChange: fn(),
    onFileChange: fn(),
    onRetry: fn(),
  },
} satisfies Meta<typeof MatchAnalysis>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Try again" }));
    await expect(args.onRetry).toHaveBeenCalledWith("de-DE");
  },
};

/** The picker keeps its place while people try one file after the other. */
export const ChooseAFile: Story = {
  args: { sourcePath: null },
  render: function ChooseAFile(args) {
    const [sourcePath, setSourcePath] = useState<string | null>(null);
    return <MatchAnalysis {...args} sourcePath={sourcePath} onFileChange={setSourcePath} />;
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("combobox", { name: "File" }));
    await userEvent.click(await screen.findByRole("option", { name: "src/settings.json" }));
    await expect(await canvas.findByText("53% reused of 14,200 words")).toBeInTheDocument();
  },
};

export const ProjectWithoutLanguages: Story = { args: { projectId: "app", languages: [] } };

export const NothingToAnalyse: Story = {
  render: () => <MatchAnalysisMessage about="provider" />,
};
