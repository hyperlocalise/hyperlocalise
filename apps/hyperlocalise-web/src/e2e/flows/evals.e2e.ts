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
/**
 * Evals: two versions of an AI translation, each a model with its instructions, translate the same
 * approved strings, and an AI judge picks the better one of each. The `eval` Lambda does the work.
 * docker/ai-mock-e2e/server.mjs says what its judge picks.
 */
import { randomUUID } from "node:crypto";

import { eq } from "drizzle-orm";
import type { Page } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { operationProgressMessages } from "@/components/ui/operation-progress.messages";
import { db, schema } from "@/lib/database/client";
import { blindReviewMessages } from "@/packages/ai/comparing-versions/blind-review.messages";
import { evalBadgesMessages } from "@/packages/ai/comparing-versions/eval-badges.messages";
import { evalListMessages } from "@/packages/ai/comparing-versions/eval-list.messages";
import { evalReportMessages } from "@/packages/ai/comparing-versions/eval-report.messages";
import { evalStringsMessages } from "@/packages/ai/comparing-versions/eval-strings.messages";
import { newEvalDialogMessages as dialogMessages } from "@/packages/ai/comparing-versions/new-eval-dialog.messages";

import { organizationPath } from "../constants";
import { getE2ePage, loginAsAdmin, openPage, useE2eBrowser } from "../fixtures/browser";
import { seedSourceFile, signInMember } from "../helpers/content-editor-fixture";
import { expectFailure } from "../helpers/failure-notice";
import {
  provisionNativeProjectFixture,
  type NativeProjectFixture,
} from "../helpers/issue-sheet-fixture";
import { openMembersPage, orgRequest } from "../helpers/members";
import { chooseProperty } from "../helpers/property-menu";
import { createApiKey, expectRefused, jsonRequest, publicApiJson } from "../helpers/public-api";
import { optionalName, uiText } from "../helpers/ui-text";
import { waitForWaitingMessages, withWorkerPaused } from "../helpers/worker-lambdas";
import { enableWorkspaceFlag } from "../helpers/workspace-flags";

const UI_TIMEOUT_MS = 30_000;
const TEST_TIMEOUT_MS = 600_000;
/** The Lambda starts, prepares the run, and works through chunks of 20 strings. */
const EVAL_WORK = { timeout: 240_000, interval: 1_000 };
const EVAL_WORKER = "eval";
const FRENCH = "fr-FR";
/** The word that the new version puts after each translation, because its instructions say so. */
const ENDING = "maintenant";
const NEW_INSTRUCTIONS = `MOCK_AI_END_WITH_${ENDING}`;
/** go-svc starts to trust or doubt the judge after this many choices of people. */
const CHOICES_NEEDED = 50;
/** A model that a new eval offers by itself. */
const MODEL = "openai/gpt-6-luna";

const byCurrent = (source: string) => `[${FRENCH}] ${source}`;
const byNew = (source: string) => `${byCurrent(source)} ${ENDING}`;

type ApprovedString = { source: string; approved: string };

/** Strings whose approved translation is the one that this version writes. */
function strings(name: string, count: number, translate: (source: string) => string) {
  return Array.from({ length: count }, (_, index): ApprovedString => {
    const source = `${name} ${index + 1}`;
    return { source, approved: translate(source) };
  });
}

/** Adds a file whose French translations a person approved. */
async function seedApproved(project: NativeProjectFixture, approved: readonly ApprovedString[]) {
  await seedSourceFile(
    project,
    `locales/evals-${randomUUID().slice(0, 8)}.json`,
    approved.map(({ source, approved: text }, index) => ({
      key: `string.${index + 1}`,
      sourceText: source,
      text,
      status: "approved" as const,
    })),
  );
  // An eval takes only what a person approved, not what AI or an import did.
  await db
    .update(schema.projectTranslations)
    .set({ reviewedByUserId: project.userId, reviewedAt: new Date() })
    .where(eq(schema.projectTranslations.projectId, project.projectId));
}

/** An admin of a workspace that has evals, with a project of approved French translations. */
async function provisionEvals(approved: readonly ApprovedString[]) {
  const page = getE2ePage();
  const admin = await loginAsAdmin(page);
  const project = await provisionNativeProjectFixture(admin, "Evals");
  await seedApproved(project, approved);
  await enableWorkspaceFlag(admin, "workspace-evals");
  return { page, admin, project };
}

function evalsPath(project: NativeProjectFixture, path = "") {
  return organizationPath(project.organizationSlug, `/evals${path}`);
}

async function openNewEval(page: Page, project: NativeProjectFixture) {
  await openPage(page, evalsPath(project), "page-evals");
  await page
    .getByRole("button", { name: uiText(evalListMessages.newEval), exact: true })
    .click({ timeout: UI_TIMEOUT_MS });
  const dialog = page.getByRole("dialog", { name: uiText(dialogMessages.title), exact: true });
  // The project has one language, so choosing it is enough.
  await chooseProperty(dialog, uiText(dialogMessages.project), project.projectName);
  // An eval compares two models or two prompts. The AI mock tells only prompts apart.
  await dialog
    .getByRole("radiogroup", { name: uiText(dialogMessages.compare), exact: true })
    .getByText(uiText(dialogMessages.prompts), { exact: true })
    .click();
  const newPrompt = dialog.getByRole("region", {
    name: uiText(dialogMessages.newPrompt),
    exact: true,
  });
  return {
    dialog,
    instructions: newPrompt.getByRole("textbox", {
      name: optionalName(dialogMessages.instructions),
      exact: true,
    }),
    start: dialog.getByRole("button", { name: uiText(dialogMessages.start), exact: true }),
  };
}

/** Compares today's prompt with one that has instructions, and returns the eval's ID. */
async function startEval(page: Page, project: NativeProjectFixture) {
  const { instructions, start } = await openNewEval(page, project);
  await instructions.fill(NEW_INSTRUCTIONS);
  await start.click();
  await page.getByTestId("page-eval").waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
  return new URL(page.url()).pathname.split("/").at(-1)!;
}

async function readRun(runId: string) {
  const [run] = await db.select().from(schema.evalRuns).where(eq(schema.evalRuns.id, runId));
  return run!;
}

async function waitForResult(runId: string) {
  return vi.waitFor(async () => {
    const run = await readRun(runId);
    expect(run).toMatchObject({ status: "done", failureCode: null });
    return run;
  }, EVAL_WORK);
}

async function readVersionNames({ baselineVersionId, candidateVersionId }: EvalRunRow) {
  const names = new Map(
    (await db.select().from(schema.evalVersions)).map(({ id, name }) => [id, name]),
  );
  return { current: names.get(baselineVersionId)!, new: names.get(candidateVersionId)! };
}

type ApiEval = { id: string; projectId: string; status: string; failureCode: string | null };
type ApiEvalResults = {
  results: Array<{
    sourceText: string;
    approvedTranslation: string;
    winner: string | null;
    baseline: { text: string } | null;
    candidate: { text: string } | null;
  }>;
  pagination: { total: number };
};

type EvalRunRow = Awaited<ReturnType<typeof readRun>>;

describe("Evals", { timeout: TEST_TIMEOUT_MS }, () => {
  useE2eBrowser();

  // @journey translate.evals
  it("compares two versions on approved strings, and says which one is better", async () => {
    const better = strings("Better", 34, byNew);
    const worse = strings("Worse", 3, byCurrent);
    // Asked twice with the versions swapped, this judge names another version each time.
    const unsure = strings("MOCK_AI_JUDGE_FIRST", 2, byNew);
    const { page, project } = await provisionEvals([...better, ...worse, ...unsure]);
    await openPage(
      page,
      organizationPath(project.organizationSlug, "/ai-engine"),
      "page-ai-engine",
    );
    await page.locator(`a[href="/org/${project.organizationSlug}/evals"]`).first().click();
    await page.getByTestId("page-evals").waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });

    const runId = await startEval(page, project);
    const run = await waitForResult(runId);
    expect(run.summary).toMatchObject({
      outcome: "better",
      strings: 39,
      compared: 39,
      ties: 2,
      baseline: { wins: 3, broken: 0 },
      candidate: { wins: 34, broken: 0 },
      failureCodes: {},
    });

    // The page follows the eval by itself.
    const names = await readVersionNames(run);
    await page
      .getByRole("heading", { name: uiText(evalReportMessages.better, { name: names.new }) })
      .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
    const wins = page
      .getByRole("table", { name: uiText(evalReportMessages.versions), exact: true })
      .getByRole("row")
      .filter({ hasText: uiText(evalReportMessages.wins) });
    expect(await wins.getByRole("cell").allInnerTexts()).toEqual(["3", "34"]);

    // What the new version lost can be read string by string.
    await page
      .getByRole("group", { name: uiText(evalStringsMessages.filter) })
      .or(page.getByRole("radiogroup", { name: uiText(evalStringsMessages.filter) }))
      .getByText(uiText(evalStringsMessages.baseline), { exact: true })
      .click();
    const list = page.getByRole("list", { name: uiText(evalStringsMessages.title), exact: true });
    await vi.waitFor(async () => {
      expect(await list.getByRole("listitem").count()).toBe(worse.length);
    });
    for (const { source } of worse) {
      const lost = list.getByRole("listitem").filter({ hasText: source });
      const text = await lost.innerText();
      expect(text).toContain(byCurrent(source));
      expect(text).toContain(byNew(source));
    }

    await openPage(page, evalsPath(project), "page-evals");
    const row = page.getByRole("row").filter({ hasText: project.projectName });
    await row
      .getByText(uiText(evalBadgesMessages.better), { exact: true })
      .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
  });

  // @journey translate.evals.api
  it("starts an eval with an API key, and reads its result string by string", async () => {
    const better = strings("Better", 34, byNew);
    const worse = strings("Worse", 3, byCurrent);
    const { page, admin, project } = await provisionEvals([...better, ...worse]);
    const { secret } = await createApiKey(page, admin, ["evals:read", "evals:write"]);
    const { secret: readOnly } = await createApiKey(page, admin, ["evals:read"]);
    const comparison = jsonRequest("POST", {
      projectId: project.projectId,
      targetLocale: FRENCH,
      baseline: { model: MODEL, name: "Today" },
      candidate: { model: MODEL, name: "With instructions", instructions: NEW_INSTRUCTIONS },
    });

    await expectRefused(readOnly, "/v1/evals", comparison, 403, "forbidden");
    const { eval: started } = await publicApiJson<{ eval: ApiEval }>(
      secret,
      "/v1/evals",
      202,
      comparison,
    );
    expect(started).toMatchObject({
      projectId: project.projectId,
      sourceLocale: "en-US",
      targetLocale: FRENCH,
      stringCount: better.length + worse.length,
      baseline: { model: MODEL, name: "Today" },
      candidate: { model: MODEL, name: "With instructions", instructions: NEW_INSTRUCTIONS },
      failureCode: null,
    });

    // A key that only reads can follow the eval and read all of it.
    const done = await vi.waitFor(async () => {
      const { eval: current } = await publicApiJson<{ eval: ApiEval }>(
        readOnly,
        `/v1/evals/${started.id}`,
      );
      expect(current).toMatchObject({ status: "done", failureCode: null });
      return current;
    }, EVAL_WORK);
    expect(done).toMatchObject({
      result: {
        outcome: "better",
        compared: better.length + worse.length,
        baseline: { wins: worse.length },
        candidate: { wins: better.length },
      },
    });

    const lost = await publicApiJson<ApiEvalResults>(
      readOnly,
      `/v1/evals/${started.id}/results?winner=baseline`,
    );
    expect(lost.pagination.total).toBe(worse.length);
    expect(lost.results.toSorted((a, b) => a.sourceText.localeCompare(b.sourceText))).toMatchObject(
      worse.map(({ source, approved }) => ({
        sourceText: source,
        approvedTranslation: approved,
        winner: "baseline",
        baseline: { text: byCurrent(source) },
        candidate: { text: byNew(source) },
      })),
    );
    const { evals } = await publicApiJson<{ evals: ApiEval[] }>(readOnly, "/v1/evals");
    expect(evals.map(({ id }) => id)).toEqual([started.id]);
  });

  // @journey translate.evals.review
  it("checks the AI judge against what a person picks without seeing the versions", async () => {
    const { page, project } = await provisionEvals([
      ...strings("Better", CHOICES_NEEDED, byNew),
      ...strings("Worse", 5, byCurrent),
    ]);
    const runId = await startEval(page, project);
    const names = await readVersionNames(await waitForResult(runId));
    const review = page.getByRole("link", { name: uiText(evalReportMessages.review), exact: true });
    await page
      .getByText(uiText(evalReportMessages.judgeProgress, { choices: 0, needed: CHOICES_NEEDED }))
      .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
    await review.click();

    const reviewPage = page.getByTestId("page-blind-review");
    await reviewPage.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
    const first = page.getByRole("group", {
      name: uiText(blindReviewMessages.first),
      exact: true,
    });
    const compared = (count: number) =>
      reviewPage.getByRole("status").filter({
        hasText: uiText(blindReviewMessages.compared, { count }),
      });
    let shownFirst = 0;
    for (let count = 0; count < CHOICES_NEEDED + 5; count += 1) {
      await compared(count).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      const text = await first.innerText();
      const isNewFirst = text.includes(ENDING);
      if (isNewFirst) shownFirst += 1;
      if (count === 0) {
        const shown = await reviewPage.innerText();
        expect(shown).not.toContain(names.current);
        expect(shown).not.toContain(names.new);
      }
      const isWorse = text.includes("Worse");
      await reviewPage
        .getByRole("button", {
          name: uiText(
            isNewFirst !== isWorse
              ? blindReviewMessages.chooseFirst
              : blindReviewMessages.chooseSecond,
          ),
        })
        .click();
    }
    // The place of a translation does not give its version away.
    expect(shownFirst).toBeGreaterThan(0);
    expect(shownFirst).toBeLessThan(CHOICES_NEEDED + 5);
    await reviewPage
      .getByText(uiText(blindReviewMessages.doneTitle), { exact: true })
      .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });

    await openPage(page, evalsPath(project, `/${runId}`), "page-eval");
    await page
      .getByText(
        uiText(evalReportMessages.judgeTrusted, {
          agreement: "100%",
          choices: CHOICES_NEEDED + 5,
        }),
      )
      .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
  });

  // @journey translate.evals.refused
  it("refuses two equal versions and too few approved strings, and starts nothing", async () => {
    const { page, project } = await provisionEvals(strings("Few", 29, byCurrent));
    const { dialog, instructions, start } = await openNewEval(page, project);
    // Both prompts are still empty, so nothing sets the two versions apart.
    await start.click();
    await dialog
      .getByText(uiText(dialogMessages.samePrompt))
      .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });

    await instructions.fill(NEW_INSTRUCTIONS);
    await start.click();
    await expectFailure(page, uiText(dialogMessages.startFailed));
    const { organizationId } = project;
    for (const table of [schema.evalRuns, schema.evalTestSets, schema.evalVersions]) {
      expect(await db.select().from(table).where(eq(table.organizationId, organizationId))).toEqual(
        [],
      );
    }
  });

  // @journey translate.evals.cancel
  it("cancels a running eval, whose waiting work is then left alone", async () => {
    const { page, project } = await provisionEvals(strings("Better", 30, byNew));
    let runId = "";
    await withWorkerPaused(EVAL_WORKER, async () => {
      runId = await startEval(page, project);
      await waitForWaitingMessages(EVAL_WORKER, 1);
      await page
        .getByRole("button", { name: uiText(operationProgressMessages.stop), exact: true })
        .click({ timeout: UI_TIMEOUT_MS });
      await page
        .getByText(uiText(evalReportMessages.cancelled), { exact: true })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
    });
    await waitForWaitingMessages(EVAL_WORKER, 0);
    expect(await readRun(runId)).toMatchObject({
      status: "cancelled",
      callsUsed: 0,
      chunksTotal: 0,
      summary: null,
    });
  });

  // @journey translate.evals.roles
  it("keeps evals from developers and reviewers, on the page and in the API", async () => {
    const { page, admin, project } = await provisionEvals(strings("Better", 30, byNew));
    for (const role of ["developer", "reviewer"] as const) {
      const { identity } = await signInMember(page, admin, role);
      const authorization = await openMembersPage(page, identity);
      for (const path of ["/evals/runs", "/evals/test-sets", "/evals/versions"]) {
        const { status } = await orgRequest(authorization, project.organizationSlug, "GET", path);
        expect(status, `${role} ${path}`).toBe(403);
      }
      await page.goto(new URL(evalsPath(project), page.url()).toString());
      await page.waitForURL((url) => !url.pathname.endsWith("/evals"), { timeout: UI_TIMEOUT_MS });
      expect(await page.getByTestId("page-evals").count(), role).toBe(0);
    }
  });
});
