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
 * The pre-translation settings: what a job reuses from memory, what it sends to AI, and what it
 * approves or locks without a person. They are changed on the project settings page, or for one job
 * in the translate dialog.
 *
 * The web app's workflow and the queued pipeline each have their own copy of these rules, so every
 * job here runs on both. The AI mock starts its answers with the language in brackets, which tells
 * them from the memory's text.
 */
import { and, eq } from "drizzle-orm";
import type { Locator, Page } from "playwright";
import type { MessageDescriptor } from "react-intl";
import { beforeAll, describe, expect, it, vi } from "vite-plus/test";

import { contentEditorQueueFilterCategoryMessages as filterFieldMessages } from "@/packages/content-editor/filtering-strings/filter-categories.messages";
import { translateFileDialogMessages } from "@/packages/files/translating-files/translate-file-dialog.messages";
import { pretranslationFieldsMessages } from "@/packages/projects/setting-editor-behavior/pretranslation-fields.messages";
import { db, schema } from "@/lib/database/client";
import { WORKSPACE_FILE_TRANSLATION_PIPELINE_FLAG } from "@/lib/flags/workos-flag-entities";
import { loadProjectPretranslationPolicy } from "@/lib/projects/load-project-pretranslation-policy";
import {
  DEFAULT_PRETRANSLATION_POLICY,
  PRETRANSLATION_MEMORY_THRESHOLD_OPTIONS,
  type PretranslationPolicy,
} from "@/lib/projects/pretranslation-policy";

import { e2eUrl, organizationPath } from "../constants";
import {
  getE2ePage,
  loginAsAdmin,
  openPage,
  useE2eBrowser,
  waitForSettledPage,
} from "../fixtures/browser";
import {
  editorRow,
  filterQueue,
  lockString,
  openContentEditor,
  queueFilterField,
  saveDraft,
  SAVED,
  seedTranslations,
  signInMember,
} from "../helpers/content-editor-fixture";
import { aiRequestsWithText } from "../helpers/ai-provider-fixture";
import type { EmulatorIdentity } from "../helpers/emulator-identity";
import { FILE_JOB_WORK, PIPELINE_RUN } from "../helpers/file-job-fixture";
import {
  callGoSvc,
  captureGoSvcAuth,
  goSvcOrgUrl,
  type GoSvcAuth,
} from "../helpers/glossary-access-fixture";
import {
  provisionNativeProjectFixture,
  type NativeProjectFixture,
} from "../helpers/issue-sheet-fixture";
import { chooseOption } from "../helpers/job-template-fixture";
import { attachMemory, seedMemory, seedMemoryEntries } from "../helpers/library-fixture";
import {
  openTranslateDialog,
  submitTranslateDialog,
  uploadFileInBrowser,
} from "../helpers/project-files";
import { BACKGROUND_WORK } from "../helpers/public-api";
import { uiText } from "../helpers/ui-text";
import { enableWorkspaceFlag } from "../helpers/workspace-flags";

const TARGET_LOCALE = "fr-FR";
const FILE = "messages.json";
const TEST_TIMEOUT_MS = 300_000;

const STRINGS = {
  exact: "Save your changes",
  /** The memory holds this text with one more word: a match of 89%. */
  fuzzy: "Open the monthly report for review",
  fresh: "Invite a new teammate",
};
const MEMORY = {
  exact: "Enregistrez vos modifications",
  fuzzy: "Ouvrez le rapport mensuel à relire maintenant",
};
/** Exact matches for strings that already have a translation. */
const TRANSLATED = { approved: "Print the invoice", locked: "Share this folder" };
/** An approved translation that is close to the strings of one test, and to no other string. */
const EXAMPLE = {
  source: "Cancel the weekly backup of every shared folder",
  translation: "Annulez la sauvegarde hebdomadaire de tous les dossiers communs",
};
const MEMORY_ENTRIES = {
  [STRINGS.exact]: MEMORY.exact,
  [TRANSLATED.approved]: "Imprimez la facture",
  [TRANSLATED.locked]: "Partagez ce dossier",
  [`${STRINGS.fuzzy} now`]: MEMORY.fuzzy,
  // Differs from a string of one test only in its number and tags: a match of 86% or more.
  "Order <b>1027</b> has shipped to your home address":
    "La commande <b>1027</b> est partie vers votre domicile",
  [EXAMPLE.source]: EXAMPLE.translation,
};
/** Below the fuzzy match's score. */
const FUZZY_THRESHOLD = 85;
/** The AI mock refuses a text with this marker, so a job that sends one to AI fails. */
const REFUSED_BY_AI = "MOCK_AI_FAIL";

type Strings = Record<string, string>;

/** What the AI mock answers for a text. */
const fromAi = (text: string) => ({
  text: `[${TARGET_LOCALE}] ${text}`,
  status: "needs_review",
  origin: "machine",
  locked: false,
});
const fromMemory = (text: string, outcome: { status?: string; locked?: boolean } = {}) => ({
  text,
  status: "needs_review",
  origin: "memory",
  locked: false,
  ...outcome,
});

/** Adds a project with one uploaded file and a read-only memory. */
async function addProject(page: Page, identity: EmulatorIdentity, strings: Strings = STRINGS) {
  const project = await provisionNativeProjectFixture(identity, "Pre-translation E2E");
  const memory = await seedMemory(project.organizationId);
  await seedMemoryEntries(memory.id, MEMORY_ENTRIES);
  await attachMemory(project, memory.id);
  await uploadFileInBrowser(page, project, {
    name: FILE,
    mimeType: "application/json",
    content: JSON.stringify(strings),
  });
  await vi.waitFor(async () => {
    expect(Object.keys(await readKeyIds(project.projectId)).sort()).toEqual(
      Object.keys(strings).sort(),
    );
  }, BACKGROUND_WORK);
  return project;
}

async function readKeyIds(projectId: string) {
  const keys = await db
    .select({ id: schema.projectTranslationKeys.id, key: schema.projectTranslationKeys.key })
    .from(schema.projectTranslationKeys)
    .where(eq(schema.projectTranslationKeys.projectId, projectId));
  return Object.fromEntries(keys.map(({ key, id }) => [key, id]));
}

/** The French translations saved in the project, by key. A string without one is left out. */
async function readResults(projectId: string) {
  const rows = await db
    .select({
      key: schema.projectTranslationKeys.key,
      text: schema.projectTranslations.text,
      status: schema.projectTranslations.status,
      origin: schema.projectTranslations.origin,
      keyId: schema.projectTranslationKeys.id,
    })
    .from(schema.projectTranslations)
    .innerJoin(
      schema.projectTranslationKeys,
      eq(schema.projectTranslationKeys.id, schema.projectTranslations.translationKeyId),
    )
    .where(
      and(
        eq(schema.projectTranslations.projectId, projectId),
        eq(schema.projectTranslations.targetLocale, TARGET_LOCALE),
      ),
    );
  const locks = await readLockedKeyIds(projectId);
  return Object.fromEntries(
    rows.map(({ key, keyId, ...row }) => [key, { ...row, locked: locks.has(keyId) }]),
  );
}

async function readLockedKeyIds(projectId: string) {
  const locks = await db
    .select({ keyId: schema.projectContentEditorSegmentLocks.externalStringId })
    .from(schema.projectContentEditorSegmentLocks)
    .where(
      and(
        eq(schema.projectContentEditorSegmentLocks.projectId, projectId),
        eq(schema.projectContentEditorSegmentLocks.targetLocale, TARGET_LOCALE),
      ),
    );
  return new Set(locks.map(({ keyId }) => keyId));
}

const readSettings = ({ organizationId, projectId }: NativeProjectFixture) =>
  loadProjectPretranslationPolicy({ organizationId, projectId });

function field(scope: Page | Locator, role: "combobox" | "switch", label: MessageDescriptor) {
  return scope.getByRole(role, { name: uiText(label), exact: true });
}

function thresholdLabel(threshold: number) {
  return threshold === 100
    ? uiText(pretranslationFieldsMessages.thresholdExact)
    : uiText(pretranslationFieldsMessages.thresholdAtLeast, { threshold });
}

async function openThresholds(page: Page, scope: Page | Locator) {
  await field(scope, "combobox", pretranslationFieldsMessages.thresholdLabel).click();
  // The choices show outside a dialog.
  await page.getByRole("option").first().waitFor({ state: "visible" });
}

const SWITCHES = {
  confirmExactMatches: pretranslationFieldsMessages.confirmLabel,
  lockExactMatches: pretranslationFieldsMessages.lockLabel,
  aiFill: pretranslationFieldsMessages.aiFillLabel,
  memoryExamples: pretranslationFieldsMessages.memoryExamplesLabel,
} satisfies Partial<Record<keyof PretranslationPolicy, MessageDescriptor>>;

type Changes = Partial<Pick<PretranslationPolicy, "memoryThreshold" | keyof typeof SWITCHES>>;

/** Changes the fields in the order given, and runs `saved` after each. */
async function changeFields(
  page: Page,
  scope: Page | Locator,
  changes: Changes,
  saved?: (change: Changes) => Promise<void>,
) {
  for (const [name, value] of Object.entries(changes)) {
    if (name === "memoryThreshold") {
      await openThresholds(page, scope);
      await page.getByRole("option", { name: thresholdLabel(Number(value)), exact: true }).click();
    } else {
      const label = SWITCHES[name as keyof typeof SWITCHES];
      // A dialog has a tick box beside the name, and a page has a switch.
      const toggle =
        scope === page
          ? field(scope, "switch", label)
          : scope.getByRole("group", { name: uiText(label), exact: true }).getByRole("checkbox");
      await toggle.click();
      await vi.waitFor(async () => expect(await toggle.isChecked()).toBe(value), SAVED);
    }
    await saved?.({ [name]: value });
  }
}

async function openSettings(page: Page, project: NativeProjectFixture) {
  await openPage(
    page,
    organizationPath(
      project.organizationSlug,
      `/projects/${project.projectId}/settings?section=content-editor`,
    ),
    "page-project-settings",
  );
  await waitForSettledPage(page);
}

/** Changes the project's settings on its settings page. Each change saves by itself. */
async function changeSettings(page: Page, project: NativeProjectFixture, changes: Changes) {
  await openSettings(page, project);
  await changeFields(page, page, changes, async (change) => {
    await vi.waitFor(async () => expect(await readSettings(project)).toMatchObject(change), SAVED);
  });
  expect(await readSettings(project)).toEqual({ ...DEFAULT_PRETRANSLATION_POLICY, ...changes });
}

async function readJobs(projectId: string) {
  return db
    .select({
      status: schema.jobs.status,
      lastError: schema.jobs.lastError,
      runId: schema.jobs.workflowRunId,
      input: schema.jobs.inputPayload,
    })
    .from(schema.jobs)
    .where(eq(schema.jobs.projectId, projectId));
}

/** Has the agent translate the file, with these changes to the dialog, and waits for the job. */
async function translate(
  page: Page,
  project: NativeProjectFixture,
  changeDialog?: (dialog: Locator) => Promise<void>,
) {
  const dialog = await openTranslateDialog(page, project, FILE);
  await changeDialog?.(dialog);
  await submitTranslateDialog(dialog);
  return vi.waitFor(async () => {
    const jobs = await readJobs(project.projectId);
    expect(jobs).toHaveLength(1);
    expect(["queued", "running"]).not.toContain(jobs[0]!.status);
    return jobs[0]!;
  }, FILE_JOB_WORK);
}

/** Chooses what fills strings before the agent does: the project's settings, the job's or nothing. */
function choosePretranslation(page: Page, dialog: Locator, option: MessageDescriptor) {
  const select = dialog.getByRole("combobox", {
    name: uiText(translateFileDialogMessages.pretranslationLabel),
  });
  return chooseOption(page, select, uiText(option));
}

describe("pre-translation settings", () => {
  useE2eBrowser();

  describe.each([
    { engine: "the workflow", pipeline: false },
    { engine: "the queued pipeline", pipeline: true },
  ])("in jobs on $engine", ({ pipeline }) => {
    let identity: EmulatorIdentity;

    beforeAll(async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      identity = await loginAsAdmin(page);
      if (pipeline) {
        await enableWorkspaceFlag(identity, WORKSPACE_FILE_TRANSLATION_PIPELINE_FLAG);
      }
    }, 180_000);

    function expectSucceeded(job: Awaited<ReturnType<typeof translate>>) {
      expect(job).toMatchObject({ status: "succeeded", lastError: null });
      expect(PIPELINE_RUN.test(job.runId ?? "")).toBe(pipeline);
    }

    // @journey translate.pre
    it(
      "fills only the exact match from memory by default, and has AI translate the rest",
      async () => {
        const page = getE2ePage();
        const project = await addProject(page, identity);
        expect(await readSettings(project)).toEqual(DEFAULT_PRETRANSLATION_POLICY);

        expectSucceeded(await translate(page, project));

        expect(await readResults(project.projectId)).toEqual({
          exact: fromMemory(MEMORY.exact),
          fuzzy: fromAi(STRINGS.fuzzy),
          fresh: fromAi(STRINGS.fresh),
        });
      },
      TEST_TIMEOUT_MS,
    );

    // @journey translate.pre
    it.each<{ rule: string; changes: Changes; exact: { status?: string; locked?: boolean } }>([
      {
        rule: "fills a close match for review once the threshold is below its score",
        changes: { memoryThreshold: FUZZY_THRESHOLD },
        exact: {},
      },
      {
        rule: "approves the exact match but not the close one when exact matches are confirmed",
        changes: { memoryThreshold: FUZZY_THRESHOLD, confirmExactMatches: true },
        exact: { status: "approved" },
      },
      {
        rule: "also locks the exact match, and only that one, when confirmed matches are locked",
        changes: {
          memoryThreshold: FUZZY_THRESHOLD,
          confirmExactMatches: true,
          lockExactMatches: true,
        },
        exact: { status: "approved", locked: true },
      },
    ])(
      "$rule",
      async ({ changes, exact }) => {
        const page = getE2ePage();
        const project = await addProject(page, identity);
        await changeSettings(page, project, changes);

        expectSucceeded(await translate(page, project));

        expect(await readResults(project.projectId)).toEqual({
          exact: fromMemory(MEMORY.exact, exact),
          fuzzy: fromMemory(MEMORY.fuzzy),
          fresh: fromAi(STRINGS.fresh),
        });
      },
      TEST_TIMEOUT_MS,
    );

    // Jobs on the workflow keep no scores.
    // @journey editor.find.memory-match
    it.runIf(pipeline)(
      "finds the filled strings by how close the match was, also after an edit",
      async () => {
        const page = getE2ePage();
        const project = await addProject(page, identity);
        await changeSettings(page, project, { memoryThreshold: FUZZY_THRESHOLD });
        expectSucceeded(await translate(page, project));

        await openContentEditor(page, project, FILE);
        const expectShown = async (...shown: (keyof typeof STRINGS)[]) => {
          await vi.waitFor(async () => {
            const found = [];
            for (const key of Object.keys(STRINGS) as (keyof typeof STRINGS)[]) {
              if (await editorRow(page, STRINGS[key]).isVisible()) found.push(key);
            }
            expect(found).toEqual(shown);
          }, SAVED);
        };
        await expectShown("exact", "fuzzy", "fresh");

        await filterQueue(
          page,
          filterFieldMessages.memoryMatch,
          uiText(filterFieldMessages.fuzzyMatch85),
        );
        await expectShown("fuzzy");
        // The score says how close the match was, so an edit doesn't change it.
        await saveDraft(page, editorRow(page, STRINGS.fuzzy), "Ouvrez le rapport mensuel");
        await vi.waitFor(async () => {
          expect((await readResults(project.projectId)).fuzzy).toMatchObject({
            text: "Ouvrez le rapport mensuel",
            origin: "human",
          });
        }, SAVED);
        await page.reload({ waitUntil: "domcontentloaded" });
        await expectShown("fuzzy");

        const typeScores = (from: string, to: string) =>
          queueFilterField(page, filterFieldMessages.memoryMatch, async () => {
            for (const [label, score] of [
              [filterFieldMessages.matchFromLabel, from],
              [filterFieldMessages.matchToLabel, to],
            ] as const) {
              await page.getByRole("textbox", { name: uiText(label), exact: true }).fill(score);
            }
          });
        await typeScores("100", "101");
        await expectShown("exact");
        await typeScores("50", "");
        await expectShown("exact", "fuzzy");
      },
      TEST_TIMEOUT_MS,
    );

    // @journey translate.file.numbers
    it(
      "puts the string's own number and tags into a match that differs only in them, for review",
      async () => {
        const page = getE2ePage();
        const project = await addProject(page, identity, {
          order: "Order <i>5512</i> has shipped to your home address",
        });
        await changeSettings(page, project, {
          memoryThreshold: FUZZY_THRESHOLD,
          confirmExactMatches: true,
          aiFill: false,
        });

        expectSucceeded(await translate(page, project));

        expect(await readResults(project.projectId)).toEqual({
          order: fromMemory("La commande <i>5512</i> est partie vers votre domicile"),
        });
      },
      TEST_TIMEOUT_MS,
    );

    // @journey translate.pre.off
    it(
      "leaves strings without a match untranslated, and asks AI for nothing, with AI off",
      async () => {
        const page = getE2ePage();
        const project = await addProject(page, identity, {
          exact: STRINGS.exact,
          fresh: `${REFUSED_BY_AI} ${STRINGS.fresh}`,
        });
        await changeSettings(page, project, { aiFill: false });

        // The job would fail if it sent the marked string to AI.
        expectSucceeded(await translate(page, project));

        expect(await readResults(project.projectId)).toEqual({
          exact: fromMemory(MEMORY.exact),
        });
      },
      TEST_TIMEOUT_MS,
    );

    // @journey translate.pre.job
    it(
      "uses a job's own settings for that job, and keeps the project's",
      async () => {
        const page = getE2ePage();
        const project = await addProject(page, identity, {
          ...STRINGS,
          fresh: `${REFUSED_BY_AI} ${STRINGS.fresh}`,
        });
        const changes = {
          memoryThreshold: FUZZY_THRESHOLD,
          confirmExactMatches: true,
          lockExactMatches: true,
          aiFill: false,
        };

        const job = await translate(page, project, async (dialog) => {
          await choosePretranslation(
            page,
            dialog,
            translateFileDialogMessages.pretranslationOverride,
          );
          await changeFields(page, dialog, changes);
        });
        expectSucceeded(job);

        expect(job.input).toMatchObject({ pretranslation: changes });
        expect(await readResults(project.projectId)).toEqual({
          exact: fromMemory(MEMORY.exact, { status: "approved", locked: true }),
          fuzzy: fromMemory(MEMORY.fuzzy),
        });
        expect(await readSettings(project)).toEqual(DEFAULT_PRETRANSLATION_POLICY);
      },
      TEST_TIMEOUT_MS,
    );

    // @journey translate.pre.keep
    it(
      "does not replace approved or locked translations with memory matches",
      async () => {
        const page = getE2ePage();
        const project = await addProject(page, identity, {
          exact: STRINGS.exact,
          ...TRANSLATED,
        });
        await seedTranslations(project, TARGET_LOCALE, {
          approved: { text: "Texte approuvé", status: "approved" },
          locked: { text: "Texte verrouillé", status: "needs_review" },
        });
        await lockString(project, (await readKeyIds(project.projectId)).locked!);
        const { approved, locked } = await readResults(project.projectId);
        await changeSettings(page, project, { confirmExactMatches: true, lockExactMatches: true });

        expectSucceeded(await translate(page, project));

        expect(approved).toMatchObject({ text: "Texte approuvé", locked: false });
        expect(locked).toMatchObject({ text: "Texte verrouillé", locked: true });
        expect(await readResults(project.projectId)).toEqual({
          exact: fromMemory(MEMORY.exact, { status: "approved", locked: true }),
          approved,
          locked,
        });
      },
      TEST_TIMEOUT_MS,
    );

    // @journey translate.pre.force
    it(
      "force translates only empty and rejected strings, without memory, even with AI off",
      async () => {
        const page = getE2ePage();
        const project = await addProject(page, identity, {
          exact: STRINGS.exact,
          fresh: STRINGS.fresh,
          rejected: "Delete this project",
          reviewed: "Rename this project",
          approved: "Archive this project",
        });
        await seedTranslations(project, TARGET_LOCALE, {
          rejected: { text: "Texte rejeté", status: "rejected" },
          reviewed: { text: "Texte à relire", status: "needs_review" },
          approved: { text: "Texte approuvé", status: "approved" },
        });
        const { approved } = await readResults(project.projectId);
        await changeSettings(page, project, { aiFill: false });

        const job = await translate(page, project, async (dialog) => {
          await choosePretranslation(page, dialog, translateFileDialogMessages.forceUntranslated);
        });
        expectSucceeded(job);

        expect(await readResults(project.projectId)).toEqual({
          exact: fromAi(STRINGS.exact),
          fresh: fromAi(STRINGS.fresh),
          rejected: fromAi("Delete this project"),
          reviewed: expect.objectContaining({
            text: "Texte à relire",
            status: "needs_review",
            locked: false,
          }),
          approved,
        });
      },
      TEST_TIMEOUT_MS,
    );
  });

  // Only the queued pipeline looks for similar translations.
  // @journey translate.examples
  it(
    "shows AI the approved translation of a similar string once the project asks for it",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const identity = await loginAsAdmin(page);
      await enableWorkspaceFlag(identity, WORKSPACE_FILE_TRANSLATION_PIPELINE_FLAG);
      // Two texts, because the AI mock keeps the requests of both projects.
      const cases = [
        { text: "Cancel the monthly backup of every shared folder", isShown: false },
        { text: "Cancel the yearly backup of every shared folder", isShown: true },
      ];
      for (const { text, isShown } of cases) {
        const project = await addProject(page, identity, { backup: text });
        // Off until someone turns it on.
        if (isShown) await changeSettings(page, project, { memoryExamples: true });

        const job = await translate(page, project);
        expect(job).toMatchObject({
          status: "succeeded",
          lastError: null,
          runId: expect.stringMatching(PIPELINE_RUN),
        });

        // The example is no match to reuse: AI writes the translation.
        expect(await readResults(project.projectId)).toEqual({ backup: fromAi(text) });
        expect(await aiRequestsWithText(text)).not.toEqual([]);
        const guided = await aiRequestsWithText(text, EXAMPLE.source, EXAMPLE.translation);
        expect(guided.length > 0, text).toBe(isShown);
      }
    },
    TEST_TIMEOUT_MS,
  );

  describe("limits and roles", () => {
    /** Sends a settings change to go-svc as the person who holds this token. */
    async function patchSettings(
      auth: GoSvcAuth,
      project: NativeProjectFixture,
      pretranslation: Partial<PretranslationPolicy>,
    ) {
      const { status, text } = await callGoSvc(
        auth,
        "PATCH",
        goSvcOrgUrl(
          auth,
          project.organizationSlug,
          "projects",
          project.projectId,
          "content-editor-behavior",
        ),
        { pretranslation },
      );
      return { status, body: JSON.parse(text) as Record<string, unknown> };
    }

    /** Asks the web app for an AI job with its own settings, as the person signed in to `page`. */
    async function requestJob(
      page: Page,
      project: NativeProjectFixture,
      pretranslation: Partial<PretranslationPolicy>,
    ) {
      const response = await page.request.post(
        e2eUrl(`/api/orgs/${project.organizationSlug}/projects/${project.projectId}/jobs`),
        {
          data: {
            type: "file",
            assignToAgent: true,
            fileInput: {
              // Refused before the file is looked up.
              sourceFileId: "file_e2e",
              fileFormat: "json",
              sourceLocale: "en-US",
              targetLocales: [TARGET_LOCALE],
              pretranslation,
            },
          },
        },
      );
      return { status: response.status(), body: await response.json() };
    }

    /** Opens the project's settings and keeps the token the page calls go-svc with. */
    const openSettingsWithAuth = (page: Page, project: NativeProjectFixture) =>
      captureGoSvcAuth(page, /\/content-editor-behavior$/, () => openSettings(page, project));

    // @journey translate.pre.refused
    it(
      "refuses a threshold below 50 or above 100, for a project and for a job",
      async () => {
        const page = getE2ePage();
        await page.context().clearCookies();
        const identity = await loginAsAdmin(page);
        const project = await provisionNativeProjectFixture(identity, "Pre-translation limits E2E");
        const auth = await openSettingsWithAuth(page, project);

        // The page offers nothing outside the range.
        await openThresholds(page, page);
        expect(await page.getByRole("option").allInnerTexts()).toEqual(
          PRETRANSLATION_MEMORY_THRESHOLD_OPTIONS.map(thresholdLabel),
        );
        await page.keyboard.press("Escape");

        for (const memoryThreshold of [49, 101]) {
          expect(await patchSettings(auth, project, { memoryThreshold })).toMatchObject({
            status: 400,
            body: { error: "invalid_project_payload" },
          });
          expect(await requestJob(page, project, { memoryThreshold })).toMatchObject({
            status: 400,
            body: { error: "invalid_job_payload" },
          });
        }
        expect(await readSettings(project)).toEqual(DEFAULT_PRETRANSLATION_POLICY);
        expect(await readJobs(project.projectId)).toEqual([]);

        // Both ends of the range are allowed.
        for (const memoryThreshold of [50, 100]) {
          expect((await patchSettings(auth, project, { memoryThreshold })).status).toBe(200);
          expect(await readSettings(project)).toMatchObject({ memoryThreshold });
        }
      },
      TEST_TIMEOUT_MS,
    );

    // @journey translate.pre.refused
    it(
      "lets only admins and localization managers change the project's settings",
      async () => {
        const page = getE2ePage();
        await page.context().clearCookies();
        const owner = await loginAsAdmin(page);
        const project = await provisionNativeProjectFixture(owner, "Pre-translation roles E2E");

        for (const role of ["developer", "translator"] as const) {
          await signInMember(page, owner, role);
          const auth = await openSettingsWithAuth(page, project);
          for (const [fieldRole, label] of [
            ["combobox", pretranslationFieldsMessages.thresholdLabel],
            ["switch", pretranslationFieldsMessages.confirmLabel],
            ["switch", pretranslationFieldsMessages.aiFillLabel],
          ] as const) {
            expect(await field(page, fieldRole, label).isDisabled(), role).toBe(true);
          }
          expect(await patchSettings(auth, project, { aiFill: false }), role).toMatchObject({
            status: 403,
            body: { error: "forbidden" },
          });
          // They may start jobs, but not one that approves matches by itself.
          expect(
            await requestJob(page, project, { confirmExactMatches: true }),
            role,
          ).toMatchObject({
            status: 403,
            body: { error: "pretranslation_approval_forbidden" },
          });
        }
        expect(await readSettings(project)).toEqual(DEFAULT_PRETRANSLATION_POLICY);
        expect(await readJobs(project.projectId)).toEqual([]);

        await signInMember(page, owner, "localization_manager");
        await changeSettings(page, project, { aiFill: false });
      },
      TEST_TIMEOUT_MS,
    );
  });
});
