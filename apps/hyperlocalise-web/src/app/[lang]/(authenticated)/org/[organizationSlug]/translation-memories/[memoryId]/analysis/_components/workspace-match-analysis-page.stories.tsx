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
import { http, HttpResponse } from "msw";
import { expect, screen, userEvent, waitFor } from "storybook/test";

import type { MatchBucket } from "@/packages/reports/measuring-work/match-bands";

import { WorkspaceMatchAnalysisPage } from "./workspace-match-analysis-page";

const memoryId = "11111111-1111-4111-8111-111111111111";
const memoryUrl = "*/v1/orgs/:organizationSlug/translation-memories/:memoryId";

/** Segments and words of each band. */
type Bands = Partial<Record<MatchBucket, [number, number]>>;
const BANDS: Record<string, Bands> = {
  "fr-FR": {
    "101": [520, 3980],
    "100": [310, 2210],
    "95-99": [140, 1330],
    "85-94": [210, 1890],
    "75-84": [120, 1140],
    "50-74": [90, 850],
    repetition: [60, 420],
    new: [390, 2380],
  },
  "de-DE": { "100": [600, 4100], "85-94": [260, 2200], repetition: [60, 420], new: [920, 7480] },
  "ja-JP": { "50-74": [40, 380], repetition: [60, 420], new: [1740, 13400] },
};
const BUCKETS: MatchBucket[] = [
  "repetition",
  "101",
  "100",
  "95-99",
  "85-94",
  "75-84",
  "50-74",
  "new",
  "unavailable",
];

function analysisHandler(bandsOf: (locale: string) => Bands) {
  return http.get("*/api/orgs/:organizationSlug/projects/:projectId/match-analysis", (info) => {
    const targetLocale = new URL(info.request.url).searchParams.get("targetLocale")!;
    const bands = BUCKETS.map((bucket) => {
      const [segments, words] = bandsOf(targetLocale)[bucket] ?? [0, 0];
      return { bucket, segments, words };
    });
    return HttpResponse.json({
      analysis: {
        targetLocale,
        segments: bands.reduce((sum, band) => sum + band.segments, 0),
        words: bands.reduce((sum, band) => sum + band.words, 0),
        bands,
        memories: [
          { id: memoryId, name: "Product UI", matchPenalty: 0 },
          { id: "m2", name: "Marketing", matchPenalty: 5 },
        ],
      },
    });
  });
}

const pageHandlers = [
  http.get(memoryUrl, () =>
    HttpResponse.json({
      memory: { id: memoryId, name: "Product UI", localeCoverage: ["en-US", "fr-FR"] },
    }),
  ),
  http.get(`${memoryUrl}/projects`, () =>
    HttpResponse.json({
      projects: [
        {
          projectId: "project_website",
          projectName: "Product website",
          priority: 0,
          writable: true,
          role: "master",
          autoPromote: true,
          matchPenalty: 0,
          sourceLocale: "en-US",
          targetLocales: ["fr-FR", "de-DE", "ja-JP"],
        },
      ],
    }),
  ),
  http.get("*/v1/orgs/:organizationSlug/projects/:projectId/files", () =>
    HttpResponse.json({
      files: ["src/dashboard.json", "src/settings.json"].map((sourcePath) => ({ sourcePath })),
    }),
  ),
];

const meta = {
  title: "App/TranslationMemories/Analysis",
  component: WorkspaceMatchAnalysisPage,
  args: { organizationSlug: "acme", memoryId },
  parameters: {
    layout: "fullscreen",
    nextjs: { appDirectory: true },
    msw: { handlers: [...pageHandlers, analysisHandler((locale) => BANDS[locale]!)] },
  },
} satisfies Meta<typeof WorkspaceMatchAnalysisPage>;

export default meta;
type Story = StoryObj<typeof meta>;

type Canvas = Parameters<NonNullable<Story["play"]>>[0]["canvas"];

async function chooseFile(canvas: Canvas) {
  const file = await canvas.findByRole("combobox", { name: "File" });
  await waitFor(() => expect(file).toBeEnabled());
  await userEvent.click(file);
  await userEvent.click(await screen.findByRole("option", { name: "src/dashboard.json" }));
}

export const ChooseFile: Story = {
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("Choose a project and a file")).toBeVisible();
  },
};

export const Default: Story = {
  play: async ({ canvas }) => {
    await chooseFile(canvas);
    await expect(await canvas.findByText("53% reused of 14,200 words")).toBeVisible();
    await expect(await canvas.findByText("0% reused of 14,200 words")).toBeVisible();
    await expect(
      canvas.getByText(
        "In French (France), 7,520 words are reused from memory. 420 words repeat earlier text in the file. The other 6,260 words need editing or new translation.",
      ),
    ).toBeVisible();
    await expect(canvas.getByRole("button", { name: "Download CSV" })).toBeEnabled();
  },
};

export const NoMatches: Story = {
  parameters: {
    msw: { handlers: [...pageHandlers, analysisHandler(() => ({ new: [1840, 14200] }))] },
  },
  play: async ({ canvas }) => {
    await chooseFile(canvas);
    await expect(await canvas.findByText(/no text in this file is close enough/)).toBeVisible();
  },
};

export const MemoryUnavailable: Story = {
  parameters: {
    msw: {
      handlers: [
        ...pageHandlers,
        http.get("*/api/orgs/:organizationSlug/projects/:projectId/match-analysis", () =>
          HttpResponse.json({ error: "memory_match_unavailable", message: "x" }, { status: 503 }),
        ),
      ],
    },
  },
  play: async ({ canvas }) => {
    await chooseFile(canvas);
    await expect((await canvas.findAllByText(/Couldn't compare/))[0]).toBeVisible();
    await waitFor(() =>
      expect(canvas.getAllByRole("button", { name: "Try again" })).toHaveLength(3),
    );
  },
};
