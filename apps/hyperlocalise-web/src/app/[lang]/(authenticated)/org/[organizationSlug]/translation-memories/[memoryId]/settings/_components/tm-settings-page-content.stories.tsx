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
import { expect, userEvent, waitFor } from "storybook/test";

import { TmSettingsPageContent } from "./tm-settings-page-content";

const memoryId = "11111111-1111-4111-8111-111111111111";
const memoryUrl = "*/v1/orgs/:organizationSlug/translation-memories/:memoryId";

const savedSettings = {
  suggestionMinScore: 75,
  draftPenalty: 5,
  autoAddFromProjects: true,
  provenanceVisibility: "workspace",
  localeFallbacks: [
    { locales: ["fr-CA"], fallbackLocale: "fr-FR", enabled: true },
    { locales: ["de-AT", "de-CH"], fallbackLocale: "de-DE", enabled: true },
    { locales: ["pt-BR"], fallbackLocale: "pt-PT", enabled: false },
  ],
};

function memoryHandler(edit: boolean) {
  return http.get(memoryUrl, () =>
    HttpResponse.json({
      memory: {
        id: memoryId,
        name: "Product UI",
        localeCoverage: ["en-US", "fr-FR", "de-DE", "pt-PT"],
        capabilities: { edit: { allowed: edit, reason: null } },
      },
    }),
  );
}

const settingsHandlers = [
  http.get(`${memoryUrl}/settings`, () => HttpResponse.json({ settings: savedSettings })),
  http.patch(`${memoryUrl}/settings`, async ({ request }) =>
    HttpResponse.json({ settings: { ...savedSettings, ...((await request.json()) as object) } }),
  ),
];

const meta = {
  title: "App/TranslationMemories/Settings",
  component: TmSettingsPageContent,
  args: { organizationSlug: "acme", memoryId },
  parameters: {
    layout: "fullscreen",
    nextjs: { appDirectory: true },
    msw: { handlers: [memoryHandler(true), ...settingsHandlers] },
  },
} satisfies Meta<typeof TmSettingsPageContent>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(await canvas.findByLabelText("Minimum match to suggest")).toHaveValue(75);
    await expect(canvas.getByRole("button", { name: "Save settings" })).toBeDisabled();
  },
};

export const DraftsNeverSuggested: Story = {
  play: async ({ canvas }) => {
    const penalty = await canvas.findByLabelText("Penalty for drafts");
    await userEvent.clear(penalty);
    await userEvent.type(penalty, "30");
    await expect(canvas.getByText(/Drafts score 70% at most/)).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Save settings" }));
    await waitFor(() =>
      expect(canvas.getByRole("button", { name: /Save settings|Saved/ })).toBeDisabled(),
    );
  },
};

export const UnfinishedRule: Story = {
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Add fallback rule" }));
    await userEvent.click(canvas.getByRole("button", { name: "Save settings" }));
    await expect(await canvas.findByText(/Choose at least one language/)).toBeVisible();
  },
};

export const ReadOnly: Story = {
  parameters: { msw: { handlers: [memoryHandler(false), ...settingsHandlers] } },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("You can't change this memory's settings")).toBeVisible();
  },
};
