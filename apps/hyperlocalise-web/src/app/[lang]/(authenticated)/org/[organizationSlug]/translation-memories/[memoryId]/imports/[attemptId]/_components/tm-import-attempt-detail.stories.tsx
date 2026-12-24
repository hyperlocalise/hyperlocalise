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
import { expect, userEvent } from "storybook/test";

import type {
  MemoryInterchangeAttempt,
  MemoryInterchangeDiagnostic,
} from "@/lib/go-svc/go-svc-client.types";

import {
  emptyImportAttempt,
  failedImportAttempt,
  finishedImportAttempt,
  previewedImportAttempt,
} from "./tm-import-attempt.fixture";
import { TmImportAttemptDetail } from "./tm-import-attempt-detail";

function handlers(
  attempt: MemoryInterchangeAttempt,
  diagnostics: MemoryInterchangeDiagnostic[] = [],
) {
  const memory = "*/v1/orgs/:organizationSlug/translation-memories/:memoryId";
  return [
    http.get(`${memory}/import-attempts/:attemptId`, () =>
      HttpResponse.json({ memoryImportAttempt: attempt, diagnostics }),
    ),
    http.get(memory, () =>
      HttpResponse.json({
        memory: {
          id: "memory-1",
          name: "Marketing site",
          status: "active",
          localeCoverage: ["en-US", "fr-FR"],
        },
      }),
    ),
  ];
}

const meta = {
  title: "App/TranslationMemories/Import",
  component: TmImportAttemptDetail,
  args: {
    organizationSlug: "acme",
    memoryId: "memory-1",
    attemptId: "attempt-1",
    currentUserId: "user-1",
    canWriteMemories: true,
  },
  parameters: { layout: "fullscreen", nextjs: { appDirectory: true } },
} satisfies Meta<typeof TmImportAttemptDetail>;

export default meta;
type Story = StoryObj<typeof meta>;

export const MapLanguages: Story = {
  parameters: { msw: { handlers: handlers(previewedImportAttempt()) } },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("button", { name: "Preview import" })).toBeEnabled();
  },
};

export const ReviewChanges: Story = {
  parameters: {
    msw: {
      handlers: handlers(
        previewedImportAttempt({
          options: { localeMapping: { en: "en-US", "fr-FR": "fr-FR", ja: null } },
        }),
      ),
    },
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("button", { name: "Import entries" })).toBeEnabled();
  },
};

export const BackToLanguages: Story = {
  ...ReviewChanges,
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Back to languages" }));
    await expect(await canvas.findByText("Skip this language")).toBeVisible();
  },
};

export const ImportNotStarted: Story = {
  parameters: {
    msw: {
      handlers: [
        http.post("*/entries/import*", () =>
          HttpResponse.json(
            { error: "conflict", message: "Another import into this memory is still running." },
            { status: 409 },
          ),
        ),
        ...ReviewChanges.parameters!.msw.handlers,
      ],
    },
  },
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Import entries" }));
    await expect(await canvas.findByRole("alert")).toHaveTextContent("Couldn't queue the import");
  },
};

export const PartlyImported: Story = {
  parameters: { msw: { handlers: handlers(finishedImportAttempt()) } },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("table", { name: "What to fix" })).toBeVisible();
    await expect(canvas.getByRole("button", { name: "Download skipped rows" })).toBeEnabled();
  },
};

export const NothingImported: Story = {
  parameters: { msw: { handlers: handlers(emptyImportAttempt()) } },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByRole("button", { name: "Import corrected file" }),
    ).toBeEnabled();
  },
};

export const FileNotReadable: Story = {
  parameters: {
    msw: {
      handlers: handlers(failedImportAttempt(), [
        {
          severity: "error",
          code: "missing_columns",
          message:
            "The first row must name the columns source_locale, target_locale, source_text, target_text, or hold two locale codes.",
        },
      ]),
    },
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("Required columns are missing")).toBeVisible();
  },
};
