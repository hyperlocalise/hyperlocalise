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
import { asc, eq } from "drizzle-orm";
import type { Locator, Page } from "playwright";
import { expect, vi } from "vite-plus/test";

import { modelMessages } from "@/components/model-picker/model-picker.messages";
import { aiCostMessages } from "@/components/ui/ai-cost.messages";
import { estimateMessages } from "@/components/ui/estimate.messages";
import { jobCostMessages } from "@/components/model-picker/job-cost.messages";
import { modelPickerMessages } from "@/packages/ai/choosing-models/model-picker.messages";
import { db, schema } from "@/lib/database/client";
import { formatModelName } from "@/lib/models/format-model-name";
import type { ModelChoice } from "@/lib/providers/shared/model-preferences";

import { uiPattern, uiText } from "./ui-text";

/** The test controls of docker/lara-mock-e2e/server.mjs, published on the host. */
const LARA_MOCK_URL = process.env.E2E_LARA_MOCK_URL ?? "http://localhost:4160";
const UI_TIMEOUT_MS = 30_000;

/** Lara on Hyperlocalise's account. */
export const LARA_MODEL: ModelChoice = { source: "managed", provider: "lara", id: "lara" };
export const LARA_NAME = formatModelName(LARA_MODEL.id);
/** Lara's reasoning mode, which costs more. */
const LARA_THINK_MODEL: ModelChoice = { ...LARA_MODEL, id: "lara-think-low" };
export const LARA_THINK_NAME = formatModelName(LARA_THINK_MODEL.id);

/** What the Lara mock makes of a text. */
export const laraTranslation = (locale: string, text: string) => `[Lara ${locale}] ${text}`;

/** A translate request the Lara mock received. */
type LaraRequest = {
  texts: string[];
  source: string | null;
  target: string;
  /** The memories and glossaries to use: none for an empty list, all in our account for null. */
  adaptTo: string[] | null;
  glossaries: string[] | null;
  /** Whether Lara was asked not to keep the text. */
  noTrace: boolean;
  /** Whether it asked for Lara Think, which has a price of its own. */
  reasoning: boolean;
  /** The Lara SDK that sent it: `lara-go` for `hl`, null for the web app. */
  sdk: string | null;
  status: number;
};

/** The requests with this in one of their texts, oldest first. */
export async function laraRequestsWithText(text: string): Promise<LaraRequest[]> {
  const url = new URL(`/requests?${new URLSearchParams({ contains: text })}`, LARA_MOCK_URL);
  const response = await fetch(url);
  expect(response.status).toBe(200);
  return ((await response.json()) as { requests: LaraRequest[] }).requests;
}

/** A text's length as Lara is billed: in characters, where an emoji counts once. */
export const characterCount = (...texts: string[]) =>
  texts.reduce((sum, text) => sum + [...text].length, 0);

/** What a job recorded for billing, oldest first. */
export async function readRecordedUsage(organizationId: string, jobId: string) {
  const rows = await db
    .select({
      operationKey: schema.usageOutbox.operationKey,
      payload: schema.usageOutbox.payload,
    })
    .from(schema.usageOutbox)
    .where(eq(schema.usageOutbox.organizationId, organizationId))
    .orderBy(asc(schema.usageOutbox.createdAt));
  return rows.filter(({ payload }) => payload.jobId === jobId);
}

const LARA_USAGE = {
  lara: { lineItemId: "mt.lara.characters", modelId: "lara/lara" },
  think: { lineItemId: "mt.lara_think.low.characters", modelId: "lara/lara-think-low" },
};

/** The source characters a job recorded for Lara or Lara Think, by target language. */
export async function readLaraCharacters(
  organizationId: string,
  jobId: string,
  engine: keyof typeof LARA_USAGE = "lara",
) {
  const { lineItemId, modelId } = LARA_USAGE[engine];
  const usage = (await readRecordedUsage(organizationId, jobId)).filter(
    ({ payload }) => payload.lineItemId === lineItemId,
  );
  const characters = usage.map(({ operationKey, payload }) => {
    expect(payload).toMatchObject({ unit: "character", modelId });
    return [operationKey.split(":").at(-1)!, Number(payload.quantity)] as const;
  });
  // One record for each language, so none is billed twice.
  expect(new Set(characters.map(([locale]) => locale)).size).toBe(characters.length);
  return Object.fromEntries(characters);
}

/** The picker "Model for this job" of an open job dialog. */
export function jobModelPicker(dialog: Locator) {
  return dialog.getByRole("combobox", { name: `${uiText(modelMessages.job)}, ` });
}

/** Has Lara, or Lara Think, do the job of an open job dialog, whatever the workspace's default is. */
export async function chooseLaraForJob(page: Page, dialog: Locator, name = LARA_NAME) {
  await jobModelPicker(dialog).click({ timeout: UI_TIMEOUT_MS });
  await page.getByRole("option", { name, exact: true }).click();
  await dialog
    .getByRole("combobox", {
      name: [uiText(modelMessages.job), name, uiText(modelPickerMessages.managed)].join(", "),
      exact: true,
    })
    .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
}

/** Waits until an open job dialog says that Lara would translate this many characters. */
export async function expectEstimatedCharacters(dialog: Locator, characters: number) {
  const page = dialog.page();
  // The cost is beside the buttons, and opens to what it is made of.
  const cost = [estimateMessages.about, aiCostMessages.under, aiCostMessages.unknown]
    .map((message) => uiPattern(message).source)
    .join("|");
  await dialog.getByRole("button", { name: new RegExp(cost) }).click({ timeout: UI_TIMEOUT_MS });
  await page
    .getByText(
      uiPattern(jobCostMessages.size, {
        characters: uiText(jobCostMessages.characters, { characters }),
      }),
    )
    .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
  await page.keyboard.press("Escape");
}

/**
 * The project's AI jobs, once all have ended, oldest first. A file job that fails starts one more by
 * itself, before it ends.
 */
export async function waitForJobs(projectId: string, work: { timeout: number }) {
  return vi.waitFor(
    async () => {
      const jobs = await db
        .select({
          id: schema.jobs.id,
          status: schema.jobs.status,
          lastError: schema.jobs.lastError,
        })
        .from(schema.jobs)
        .where(eq(schema.jobs.projectId, projectId))
        .orderBy(asc(schema.jobs.createdAt));
      expect(jobs).not.toEqual([]);
      for (const { status } of jobs) {
        expect(["queued", "running"]).not.toContain(status);
      }
      return jobs;
    },
    { interval: 1_000, ...work },
  );
}

/** Waits for the project's AI job, which must be its only one and succeed. */
export async function waitForOnlyJob(projectId: string, work: { timeout: number }) {
  const jobs = await waitForJobs(projectId, work);
  expect(jobs).toMatchObject([{ status: "succeeded", lastError: null }]);
  return jobs[0]!;
}
