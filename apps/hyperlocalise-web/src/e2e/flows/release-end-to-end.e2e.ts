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
 * HL-1360: one release from upload to approved download, with a manager, two translators and a
 * reviewer. The other editor flows test each feature alone; this one checks they work together,
 * in the order a team uses them. Each step is its own test, named after the step, and a failed step
 * skips the ones after it, so a failure names the step it happened in.
 *
 * Where the app works differently from the ticket, the step checks what the app does:
 * - Two saves of one string at once: the second is refused as stale, not last-write-wins.
 * - Mark done tells the next task's owner. A task made in the editor cannot be put after another
 *   in the UI, so the reviewer's task is seeded with `afterJobId`, as a job template would make it.
 * - "Send back" is a comment that mentions the translator; there is no reject action.
 * - The context note has no editor control yet (HL-1378), so it is set in the database.
 * - Over the limit, a save asks Save with QA errors?; a dropped placeholder is Must fix here.
 * - Find and replace sends approved strings back to draft, and restoring one version leaves it
 *   needs review, so the manager approves again before the download.
 * - A session that expires mid-task is covered by HL-1355's flow, which adds the message it needs.
 */
import { randomUUID } from "node:crypto";

import { and, eq, sql } from "drizzle-orm";
import type { Page, Response } from "playwright";
import { afterAll, describe, expect, it, vi } from "vite-plus/test";

import { contentEditorSegmentActionsMessages } from "@/components/content-editor/shared/content-editor-chrome.messages";
import { contentEditorSegmentRevisionsMessages } from "@/components/content-editor/activity-log/content-editor-segment-revisions.messages";
import { useContentEditorMutationsMessages } from "@/components/content-editor/project-file/use-content-editor-mutations.messages";
import { projectFileCatWorkspaceMessages } from "@/components/content-editor/project-file/project-file-content-editor-workspace.messages";
import { contentEditorQueueFilterCategoryMessages } from "@/components/content-editor/queue/content-editor-queue-filter-categories.messages";
import {
  contentEditorLockedStringMessages,
  contentEditorQueuePanelMessages,
} from "@/components/content-editor/shared/content-editor.messages";
import { contentEditorTmSearchMessages } from "@/components/content-editor/intelligence/content-editor-tm-search.messages";
import { db, schema } from "@/lib/database/client";
import type { OrganizationMembershipRole } from "@/lib/database/types";
import { insertJobs } from "@/lib/job-change-events/job-writes";
import { DEFAULT_QA_POLICY } from "@/lib/qa/qa-policy";
import { ensureDefaultWorkspaceTeamMembership } from "@/lib/teams/default-workspace-team";

import {
  getE2ePage,
  loginAsAdmin,
  loginAsIdentity,
  provisionWorkspaceMember,
  useE2eBrowser,
} from "../fixtures/browser";
import { openSecondBrowser } from "../helpers/access-fixture";
import {
  approveButton,
  chooseStringAction,
  editorRow,
  filterQueue,
  forgetEditorTips,
  openContentEditor,
  openRow,
  SAVED,
  skipEditorIntroduction,
  tickRows,
  typeTranslation,
} from "../helpers/content-editor-fixture";
import { runCron } from "../helpers/cron";
import { markdownDocument, showView } from "../helpers/document-fixture";
import {
  addScreenshot,
  addTagsToSelected,
  applyAdvancedFilter,
  bulkApprove,
  chooseBulkAction,
  commentThread,
  createTask,
  editSourceText,
  expectQueueRows,
  filterByTag,
  handTaskTo,
  leaveSelection,
  markTaskDone,
  openTaskFromMyJobs,
  postComment,
  readLocaleRevisions,
  readLocaleTranslations,
  readNotifications,
  readStringEvents,
  replyAndResolve,
  resetAdvancedFilter,
  saveAndExpectMustFix,
  saveAndKeepEditing,
  setCharacterLimit,
  skipRow,
  startAiTranslation,
  tickAllLoaded,
  typeAnyTranslation,
  waitForBlockingFinding,
} from "../helpers/editor-actions";
import {
  openEditorTool,
  searchTranslationMemory,
  seedEditorGlossary,
  seedEditorMemory,
  targetBox,
  targetText,
  tmSearchResult,
  waitForTmMatch,
} from "../helpers/editor-glossary-tm-fixture";
import type { EmulatorIdentity, PersonName } from "../helpers/emulator-identity";
import {
  provisionNativeProjectFixture,
  resolveIdentityOrganizationAndUser,
  type NativeProjectFixture,
} from "../helpers/issue-sheet-fixture";
import {
  downloadApprovedTranslations,
  openFilesPage,
  uploadFileInBrowser,
} from "../helpers/project-files";
import { BACKGROUND_WORK } from "../helpers/public-api";
import { openFindReplace, replaceAll, runFind } from "../helpers/find-replace-fixture";
import { uiText } from "../helpers/ui-text";

const STEP_TIMEOUT = 300_000;
const UI_TIMEOUT = 30_000;
const FRENCH = "fr-FR";
const GERMAN = "de-DE";
const LANGUAGES = [FRENCH, GERMAN] as const;
const TAG = "release-12";
const PRODUCT = "Acme";
const RENAMED = "Acme Cloud";

const MANAGER: PersonName = { firstName: "Mila", lastName: "Manager" };
const TRANSLATOR_FR: PersonName = { firstName: "Fleur", lastName: "Translator" };
const TRANSLATOR_DE: PersonName = { firstName: "Dieter", lastName: "Translator" };
const REVIEWER: PersonName = { firstName: "Rita", lastName: "Reviewer" };

// ---------------------------------------------------------------------------------------------
// The release
// ---------------------------------------------------------------------------------------------

const JSON_NAME = "release-12.json";
const DOC_NAME = "release-12-notes.md";

const TYPO = "Hello {name}, welcome bakc to Acme";
const FIXED = "Hello {name}, welcome back to Acme";
const QUESTION = "Is “bakc” a typo for “back”?";
const ANSWER = "Yes, I have fixed the source.";

/**
 * The strings translators work on, with each one's French and German. `plural` rows are typed as
 * their whole ICU message.
 */
const TASK_STRINGS = {
  button_save: { source: "Save changes", fr: "Enregistrer", de: "Speichern" },
  button_cancel: { source: "Cancel", fr: "Annuler", de: "Abbrechen" },
  button_upgrade: { source: "Upgrade plan", fr: "Passer à Pro", de: "Upgraden" },
  greeting: {
    source: TYPO,
    fr: "Bonjour {name}, bon retour sur Acme",
    de: "Hallo {name}, willkommen zurück bei Acme",
  },
  invoice_due: {
    source: "Invoice {number} is due on {date}",
    fr: "La facture {number} est due le {date}",
    de: "Rechnung {number} ist am {date} fällig",
  },
  licences_used: {
    source: "{used} of {total} licences in use",
    fr: "{used} sur {total} licences utilisées",
    de: "{used} von {total} Lizenzen belegt",
  },
  seat_count: { source: "Seat count", fr: "Nombre de postes", de: "Anzahl der Plätze" },
  files_count: {
    source: "{count, plural, one {# file} other {# files}}",
    fr: "{count, plural, one {# fichier} other {# fichiers}}",
    de: "{count, plural, one {# Datei} other {# Dateien}}",
    plural: true,
  },
  members_count: {
    source: "{count, plural, one {# member} other {# members}}",
    fr: "{count, plural, one {# membre} other {# membres}}",
    de: "{count, plural, one {# Mitglied} other {# Mitglieder}}",
    plural: true,
  },
  days_left: {
    source: "{count, plural, one {# day left} other {# days left}}",
    fr: "{count, plural, one {# jour restant} other {# jours restants}}",
    de: "{count, plural, one {# Tag übrig} other {# Tage übrig}}",
    plural: true,
  },
  role_label: {
    source: "{role, select, admin {Administrator} other {Member}}",
    fr: "{role, select, admin {Administrateur} other {Membre}}",
    de: "{role, select, admin {Administrator} other {Mitglied}}",
  },
  status_notice: {
    source: '<b>Acme</b> is now <a href="/status">fully operational</a>',
    fr: '<b>Acme</b> est de nouveau <a href="/status">pleinement opérationnel</a>',
    de: '<b>Acme</b> ist wieder <a href="/status">voll einsatzbereit</a>',
  },
} as const satisfies Record<string, { source: string; fr: string; de: string; plural?: boolean }>;

type TaskKey = keyof typeof TASK_STRINGS;
const TASK_KEYS = Object.keys(TASK_STRINGS) as TaskKey[];
const BUTTON_KEYS = ["button_save", "button_cancel", "button_upgrade"] as const;
const PLURAL_KEYS = ["files_count", "members_count", "days_left"] as const;
const CHARACTER_LIMIT = 12;

const LEGAL = {
  legal_terms: "By continuing you accept the Acme terms of service.",
  legal_privacy: "We process your data as the privacy notice describes.",
} as const;

/** Imported with a French translation that drops its placeholder: a Must fix row. */
const PROMO = { key: "promo", source: "Save {percent} on Acme Pro today" } as const;
const PROMO_BROKEN_FR = "Économisez sur Acme Pro aujourd'hui";

/** Plain strings the AI translates. Several name the product, for find and replace. */
const PLAIN_STRINGS = Object.fromEntries(
  [
    "Acme dashboard",
    "Open the Acme app",
    "Your Acme trial ends soon",
    "Contact Acme support",
    "Acme keeps your work safe",
    "Download the Acme desktop app",
    "Activity feed",
    "Recent projects",
    "Shared with me",
    "Archived items",
    "Notification settings",
    "Billing history",
    "Payment method",
    "Team directory",
    "Audit trail",
    "Storage usage",
    "Connected apps",
    "Security keys",
    "Language and region",
    "Keyboard shortcuts",
    "Help centre",
    "Release notes",
    "System status",
    "Privacy controls",
    "Export your data",
    "Delete your account",
    "Sign out everywhere",
    "Two-step verification",
    "Session timeout",
    "Data retention",
    "Workspace logo",
  ].map((source, index) => [`plain_${String(index + 1).padStart(2, "0")}`, source]),
);

const SOURCE_JSON: Record<string, string> = {
  ...Object.fromEntries(TASK_KEYS.map((key) => [key, TASK_STRINGS[key].source])),
  ...LEGAL,
  [PROMO.key]: PROMO.source,
  ...PLAIN_STRINGS,
};
const STRING_COUNT = Object.keys(SOURCE_JSON).length;

const DOC_PARAGRAPHS = [
  "Acme release 12",
  "Acme now syncs your files every minute.",
  "You can invite your whole team to Acme.",
  "Billing moves to the first day of each month.",
] as const;
const SOURCE_DOC = markdownDocument([`# ${DOC_PARAGRAPHS[0]}`, ...DOC_PARAGRAPHS.slice(1)]);

/** The AI mock's reply for a text in a language. */
const ai = (locale: string, source: string) => `[${locale}] ${source}`;

// ---------------------------------------------------------------------------------------------
// People and browsers
// ---------------------------------------------------------------------------------------------

type Person = {
  name: PersonName;
  identity: EmulatorIdentity;
  userId: string;
  page: Page;
  close?: () => Promise<void>;
};

/** A member of the owner's workspace and the project's team, who has not signed in yet. */
async function addMember(
  owner: EmulatorIdentity,
  organizationId: string,
  role: OrganizationMembershipRole,
  name: PersonName,
) {
  const identity = await provisionWorkspaceMember(owner, role, name);
  const { user } = await resolveIdentityOrganizationAndUser(identity);
  await ensureDefaultWorkspaceTeamMembership({ organizationId, userId: user.id });
  return { identity, userId: user.id };
}

/** Signs a person in on their own browser, so several people work at once. */
async function signInOwnBrowser(
  shared: Page,
  member: { identity: EmulatorIdentity; userId: string },
  name: PersonName,
): Promise<Person> {
  const { page, close } = await openSecondBrowser(shared);
  await loginAsIdentity(page, member.identity);
  return { ...member, name, page, close };
}

type World = {
  project: NativeProjectFixture;
  manager: Person;
  fr: Person;
  de: Person;
  reviewer: Person;
  keyIds: Record<string, string>;
  docKeyIds: Record<string, string>;
  tasks: Record<typeof FRENCH | typeof GERMAN, { taskId: string; title: string }>;
  reviewTaskId: string;
};

let world: World | undefined;

function w() {
  if (!world) throw new Error("The workspace was not set up");
  return world;
}

const taskRef = (locale: typeof FRENCH | typeof GERMAN) => ({
  organizationSlug: w().project.organizationSlug,
  projectId: w().project.projectId,
  taskId: w().tasks[locale].taskId,
});

// ---------------------------------------------------------------------------------------------
// Database reads
// ---------------------------------------------------------------------------------------------

async function readKeys(projectId: string) {
  const keys = schema.projectTranslationKeys;
  return db
    .select({
      id: keys.id,
      key: keys.key,
      sourceText: keys.sourceText,
      tags: keys.tags,
      maxLength: keys.maxLength,
      context: keys.context,
    })
    .from(keys)
    .where(eq(keys.projectId, projectId));
}

async function readLockedKeyIds(projectId: string, targetLocale: string) {
  const locks = schema.projectContentEditorSegmentLocks;
  const rows = await db
    .select({ id: locks.externalStringId })
    .from(locks)
    .where(and(eq(locks.projectId, projectId), eq(locks.targetLocale, targetLocale)));
  return rows.map((row) => row.id).sort();
}

async function readJob(jobId: string) {
  const [job] = await db.select().from(schema.jobs).where(eq(schema.jobs.id, jobId));
  return job;
}

/** The project's translations in a language, by key: text and status only. */
async function readTexts(locale: string) {
  const rows = await readLocaleTranslations(w().project.projectId, locale);
  return Object.fromEntries(
    Object.entries(rows).map(([key, row]) => [key, { text: row.text, status: row.status }]),
  );
}

/** What an approved-only download of the JSON holds: approved text, else the source. */
async function expectedJsonDownload(locale: string) {
  const rows = await readLocaleTranslations(w().project.projectId, locale);
  return Object.fromEntries(
    Object.entries(SOURCE_JSON).map(([key, source]) => {
      const sourceNow = key === "greeting" ? FIXED : source;
      const row = rows[key];
      return [key, row?.status === "approved" ? row.text : sourceNow];
    }),
  );
}

// ---------------------------------------------------------------------------------------------
// Editor shortcuts
// ---------------------------------------------------------------------------------------------

/** Opens the release JSON, or the notes in the grid, as this person, in a language. */
async function openRelease(page: Page, file: "json" | "doc" = "json", locale: string = FRENCH) {
  await openContentEditor(
    page,
    w().project,
    file === "json" ? JSON_NAME : DOC_NAME,
    undefined,
    locale,
  );
  if (file === "doc") await showView(page, "grid");
}

/** Saves the open row with Mod+S and waits for the text to reach the database. */
async function saveWithKeyboard(page: Page, locale: string, key: string, text: string) {
  await page.keyboard.press("ControlOrMeta+KeyS");
  await vi.waitFor(async () => {
    expect((await readTexts(locale))[key]).toEqual({ text, status: "draft" });
  }, SAVED);
}

/** Types and saves a task string as a translator, in a language. */
async function translateTaskString(person: Person, locale: string, key: TaskKey) {
  const string = TASK_STRINGS[key];
  const text = locale === FRENCH ? string.fr : string.de;
  const row = editorRow(person.page, string.source);
  await typeAnyTranslation(person.page, row, text, "plural" in string && string.plural);
  await saveWithKeyboard(person.page, locale, key, text);
}

/**
 * Opens a translator's task from My jobs into its editor. The editor shows its introduction on a
 * first visit, which the browser and the account both remember, so both are cleared first.
 */
async function openTask(person: Person, locale: typeof FRENCH | typeof GERMAN) {
  await person.page.evaluate(() => localStorage.clear());
  await forgetEditorTips(w().project.organizationId);
  await openTaskFromMyJobs(person.page, w().project.organizationSlug, w().tasks[locale]);
  await skipEditorIntroduction(person.page);
}

/** The keys of one file: the JSON's, or the notes' paragraphs. */
function isFileKey(file: "json" | "doc", key: string) {
  return file === "doc" ? key.startsWith("md.") : key in SOURCE_JSON;
}

/**
 * Approves every string of a file the queue lists as not approved, in one language, except the
 * rows named, and checks the toast that counts what was approved and what was refused. An empty
 * translation is not listed; the Must fix row is refused.
 */
async function approveRemaining(
  page: Page,
  file: "json" | "doc",
  locale: string,
  options: { leaveOut?: readonly string[]; tag?: string } = {},
) {
  await openRelease(page, file, locale);
  await filterQueue(
    page,
    contentEditorQueueFilterCategoryMessages.status,
    uiText(contentEditorQueuePanelMessages.filterNeedsReview),
  );
  if (options.tag) await filterByTag(page, options.tag);
  const waiting = Object.entries(await readTexts(locale)).filter(
    ([key, row]) => isFileKey(file, key) && row.status !== "approved" && row.text.trim() !== "",
  );
  await vi.waitFor(
    async () => expect(await page.locator("[data-segment-row]").count()).toBe(waiting.length),
    SAVED,
  );
  if (waiting.length === 0) return;
  await tickAllLoaded(page);
  for (const sourceText of options.leaveOut ?? []) {
    await editorRow(page, sourceText).getByRole("checkbox").uncheck();
  }
  const leftOut = new Set(options.leaveOut ?? []);
  const ticked = waiting.filter(([key]) => !leftOut.has(SOURCE_JSON[key] ?? ""));
  const failed = ticked.filter(([key]) => key === PROMO.key).length;
  const approved = ticked.length - failed;
  await bulkApprove(
    page,
    failed === 0
      ? uiText(projectFileCatWorkspaceMessages.bulkApproveDone, { approved })
      : uiText(projectFileCatWorkspaceMessages.bulkApprovePartial, {
          approved,
          untranslated: 0,
          locked: 0,
          failed,
        }),
  );
  await leaveSelection(page);
  return ticked.map(([key]) => key);
}

function isTranslationSave(response: Response) {
  return response.request().method() === "POST" && response.url().endsWith("/cat/translations");
}

// ---------------------------------------------------------------------------------------------
// Steps
// ---------------------------------------------------------------------------------------------

let failedStep: string | undefined;

/** A named step. It is skipped once a step before it failed, so the first failure names itself. */
function step(name: string, run: () => Promise<void>) {
  it(
    name,
    async (context) => {
      if (failedStep) context.skip(`step "${failedStep}" failed`);
      try {
        await run();
      } catch (error) {
        failedStep = name;
        throw error;
      }
    },
    STEP_TIMEOUT,
  );
}

describe("one release from upload to approved download", () => {
  useE2eBrowser();

  afterAll(async () => {
    for (const person of [world?.fr, world?.de, world?.reviewer]) await person?.close?.();
  });

  step("0. sets up a workspace with a manager, two translators and a reviewer", async () => {
    const page = getE2ePage();
    await page.context().clearCookies();
    const owner = await loginAsAdmin(page);
    const project = await provisionNativeProjectFixture(owner, "Release 12", {
      targetLocales: [...LANGUAGES],
    });
    const { organizationId } = project;
    await db
      .update(schema.projects)
      .set({
        sourceTextEditable: true,
        approvedTranslationsOnSourceChange: "needs_review",
        // A dropped placeholder is Must fix. Over the character limit stays an error to confirm.
        qaCheckPolicy: {
          ...DEFAULT_QA_POLICY,
          placeholder_mismatch: { enabled: true, severity: "error", dismissible: false },
        },
      })
      .where(eq(schema.projects.id, project.projectId));
    await seedEditorGlossary(project, [
      {
        primaryTerm: "seat count",
        terms: [
          { locale: "en-US", term: "Seat count" },
          { locale: FRENCH, term: TASK_STRINGS.seat_count.fr },
        ],
      },
    ]);
    await seedEditorMemory(project, {
      [TASK_STRINGS.invoice_due.source]: TASK_STRINGS.invoice_due.fr,
    });

    const manager = await addMember(owner, organizationId, "localization_manager", MANAGER);
    const fr = await addMember(owner, organizationId, "translator", TRANSLATOR_FR);
    const de = await addMember(owner, organizationId, "translator", TRANSLATOR_DE);
    const reviewer = await addMember(owner, organizationId, "reviewer", REVIEWER);

    await page.context().clearCookies();
    await loginAsIdentity(page, manager.identity);
    world = {
      project,
      manager: { ...manager, name: MANAGER, page },
      fr: await signInOwnBrowser(page, fr, TRANSLATOR_FR),
      de: await signInOwnBrowser(page, de, TRANSLATOR_DE),
      reviewer: await signInOwnBrowser(page, reviewer, REVIEWER),
      keyIds: {},
      docKeyIds: {},
      tasks: {} as World["tasks"],
      reviewTaskId: "",
    };
  });

  step("1. the manager uploads a JSON file and a Markdown document", async () => {
    const { project, manager } = w();
    await uploadFileInBrowser(manager.page, project, {
      name: JSON_NAME,
      mimeType: "application/json",
      content: `${JSON.stringify(SOURCE_JSON, null, 2)}\n`,
    });
    await uploadFileInBrowser(manager.page, project, {
      name: DOC_NAME,
      mimeType: "text/markdown",
      content: SOURCE_DOC,
    });
    const keys = await vi.waitFor(async () => {
      const rows = await readKeys(project.projectId);
      expect(rows.filter((row) => !row.key.startsWith("md."))).toHaveLength(STRING_COUNT);
      expect(rows.filter((row) => row.key.startsWith("md."))).toHaveLength(DOC_PARAGRAPHS.length);
      return rows;
    }, BACKGROUND_WORK);
    for (const row of keys) {
      if (row.key.startsWith("md.")) w().docKeyIds[row.sourceText] = row.id;
      else {
        w().keyIds[row.key] = row.id;
        expect(row.sourceText).toBe(SOURCE_JSON[row.key]);
      }
    }
    expect(Object.keys(w().docKeyIds).sort()).toEqual([...DOC_PARAGRAPHS].sort());
    for (const locale of LANGUAGES) expect(await readTexts(locale)).toEqual({});
  });

  step("2. the manager prepares the strings: filter, tag, limits, locks, context", async () => {
    const { project, manager, keyIds } = w();
    const { page } = manager;
    await openRelease(page);

    // Uploaded ICU plurals are plurals to the filter (fixed alongside this flow).
    await applyAdvancedFilter(page, { stringType: "plural", translationStatus: "untranslated" });
    await vi.waitFor(
      async () => expect(await page.locator("[data-segment-row]").count()).toBe(PLURAL_KEYS.length),
      SAVED,
    );
    await resetAdvancedFilter(page);

    await applyAdvancedFilter(page, { translationStatus: "untranslated" });
    await vi.waitFor(
      async () => expect(await page.locator("[data-segment-row]").count()).toBe(STRING_COUNT),
      SAVED,
    );
    await tickAllLoaded(page);
    await addTagsToSelected(page, [TAG]);
    await leaveSelection(page);
    await resetAdvancedFilter(page);
    await vi.waitFor(async () => {
      const rows = await readKeys(project.projectId);
      for (const row of rows.filter((r) => !r.key.startsWith("md."))) {
        expect(row.tags, row.key).toContain(TAG);
      }
    }, SAVED);

    for (const key of BUTTON_KEYS) {
      await setCharacterLimit(page, editorRow(page, TASK_STRINGS[key].source), CHARACTER_LIMIT);
    }
    await vi.waitFor(async () => {
      const rows = await readKeys(project.projectId);
      for (const key of BUTTON_KEYS) {
        expect(rows.find((row) => row.key === key)?.maxLength, key).toBe(CHARACTER_LIMIT);
      }
    }, SAVED);

    await tickRows(page, Object.values(LEGAL));
    await chooseBulkAction(page, contentEditorQueuePanelMessages.bulkLock);
    await leaveSelection(page);
    const legalIds = Object.keys(LEGAL)
      .map((key) => keyIds[key]!)
      .sort();
    await vi.waitFor(
      async () => expect(await readLockedKeyIds(project.projectId, FRENCH)).toEqual(legalIds),
      SAVED,
    );

    // Context is imported, with no editor write control yet (HL-1378).
    await db
      .update(schema.projectTranslationKeys)
      .set({ context: "Shown on the dashboard after sign-in." })
      .where(eq(schema.projectTranslationKeys.id, keyIds.greeting!));
    await openRow(editorRow(page, TYPO));
    await addScreenshot(page, "dashboard.png");
    await vi.waitFor(async () => {
      const shots = await db
        .select({ id: schema.projectVisualContextScreenshots.id })
        .from(schema.projectVisualContextScreenshots)
        .where(eq(schema.projectVisualContextScreenshots.projectId, project.projectId));
      expect(shots).toHaveLength(1);
    }, SAVED);
  });

  step("3. the manager has the AI translate plain strings and hands out the rest", async () => {
    const { project, manager, keyIds, reviewer, fr, de } = w();
    const { page } = manager;
    const plain = Object.values(PLAIN_STRINGS);

    await openRelease(page);
    await tickRows(page, plain);
    await startAiTranslation(page, { all: LANGUAGES, wanted: LANGUAGES });
    await leaveSelection(page);
    await openRelease(page, "doc");
    await tickAllLoaded(page);
    await startAiTranslation(page, { all: LANGUAGES, wanted: LANGUAGES });
    await leaveSelection(page);

    for (const locale of LANGUAGES) {
      await vi.waitFor(async () => {
        const texts = await readTexts(locale);
        for (const [key, source] of Object.entries(PLAIN_STRINGS)) {
          expect(texts[key], key).toEqual({ text: ai(locale, source), status: "needs_review" });
        }
        expect(Object.keys(texts)).toHaveLength(plain.length + DOC_PARAGRAPHS.length);
      }, BACKGROUND_WORK);
    }
    const [firstAi] = await readLocaleRevisions(keyIds.plain_01!, FRENCH);
    expect(firstAi).toMatchObject({ origin: "machine", text: ai(FRENCH, PLAIN_STRINGS.plain_01!) });

    // One task per language, due in three days.
    const due = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000);
    const dueDate = due.toISOString().slice(0, 10);
    const run = randomUUID().slice(0, 6);
    await openRelease(page);
    for (const locale of LANGUAGES) {
      const title = `Release 12 ${locale} ${run}`;
      await tickRows(
        page,
        TASK_KEYS.map((key) => TASK_STRINGS[key].source),
      );
      await createTask(page, { title, languages: { all: LANGUAGES, wanted: [locale] }, dueDate });
      await leaveSelection(page);
      const [job] = await db
        .select()
        .from(schema.jobs)
        .where(
          and(
            eq(schema.jobs.projectId, project.projectId),
            sql`${schema.jobs.inputPayload}->'metadata'->>'title' = ${title}`,
          ),
        );
      expect(job, title).toBeDefined();
      expect(job!.inputPayload).toMatchObject({ targetLocales: [locale] });
      const keys = await db
        .select({ id: schema.translationJobKeys.translationKeyId })
        .from(schema.translationJobKeys)
        .where(eq(schema.translationJobKeys.jobId, job!.id));
      expect(keys.map((k) => k.id).sort()).toEqual(TASK_KEYS.map((key) => keyIds[key]!).sort());
      w().tasks[locale] = { taskId: job!.id, title };
    }

    for (const [locale, person] of [
      [FRENCH, fr],
      [GERMAN, de],
    ] as const) {
      await handTaskTo(page, taskRef(locale), person.identity.email);
      await vi.waitFor(
        async () =>
          expect((await readJob(w().tasks[locale].taskId))?.ownerUserId).toBe(person.userId),
        SAVED,
      );
    }

    // The editor cannot put a task after another, so the reviewer's step is seeded behind the
    // French task, as a job template makes it.
    const reviewTaskId = `job_${randomUUID()}`;
    await insertJobs(db, {
      values: {
        id: reviewTaskId,
        organizationId: project.organizationId,
        projectId: project.projectId,
        ownerUserId: reviewer.userId,
        assigneeType: "user",
        kind: "proofread",
        status: "queued",
        afterJobId: w().tasks[FRENCH].taskId,
        inputPayload: {
          sourceLocale: "en-US",
          targetLocales: [FRENCH],
          metadata: { title: `Review release 12 ${run}`, workflowTaskStep: "proofread" },
        },
      },
    });
    await db.insert(schema.translationJobDetails).values({ jobId: reviewTaskId, type: "keys" });
    w().reviewTaskId = reviewTaskId;
  });

  step(
    "4 and 7. translator FR works the task while translator DE works the same file at once",
    async () => {
      const { project, manager, fr, de, keyIds } = w();

      for (const [person, locale] of [
        [fr, FRENCH],
        [de, GERMAN],
      ] as const) {
        await openTask(person, locale);
        await editorRow(person.page, TASK_STRINGS.button_save.source).waitFor({
          timeout: UI_TIMEOUT,
        });
      }

      const frenchWork = async () => {
        const { page } = fr;
        // A memory match, taken with the keyboard.
        const invoice = editorRow(page, TASK_STRINGS.invoice_due.source);
        await openRow(invoice);
        await openEditorTool(page, "tm");
        await waitForTmMatch(page, TASK_STRINGS.invoice_due.fr);
        await targetBox(invoice).click();
        await page.keyboard.press("Alt+Digit1");
        await vi.waitFor(
          async () => expect(await targetText(invoice)).toBe(TASK_STRINGS.invoice_due.fr),
          SAVED,
        );
        await saveWithKeyboard(page, FRENCH, "invoice_due", TASK_STRINGS.invoice_due.fr);

        // A glossary term, inserted from the Details search.
        const seats = editorRow(page, TASK_STRINGS.seat_count.source);
        await openRow(seats);
        await targetBox(seats).click();
        await searchTranslationMemory(page, "seat count");
        await tmSearchResult(page, TASK_STRINGS.seat_count.fr)
          .first()
          .getByRole("button", { name: uiText(contentEditorTmSearchMessages.insert), exact: true })
          .click({ timeout: UI_TIMEOUT });
        await vi.waitFor(
          async () => expect(await targetText(seats)).toBe(TASK_STRINGS.seat_count.fr),
          SAVED,
        );
        await targetBox(seats).click();
        await saveWithKeyboard(page, FRENCH, "seat_count", TASK_STRINGS.seat_count.fr);

        // Over the character limit: caught, then fixed.
        const upgrade = editorRow(page, TASK_STRINGS.button_upgrade.source);
        await typeTranslation(page, upgrade, "Mettre à niveau le forfait");
        await waitForBlockingFinding(upgrade);
        await saveAndKeepEditing(page, upgrade);
        await typeTranslation(page, upgrade, TASK_STRINGS.button_upgrade.fr);
        await saveWithKeyboard(page, FRENCH, "button_upgrade", TASK_STRINGS.button_upgrade.fr);

        // A dropped placeholder: Must fix, then fixed.
        const licences = editorRow(page, TASK_STRINGS.licences_used.source);
        await typeTranslation(page, licences, "{used} licences utilisées");
        await waitForBlockingFinding(licences);
        await saveAndExpectMustFix(page, licences);
        expect((await readTexts(FRENCH)).licences_used).toBeUndefined();
        await typeTranslation(page, licences, TASK_STRINGS.licences_used.fr);
        await saveWithKeyboard(page, FRENCH, "licences_used", TASK_STRINGS.licences_used.fr);

        // A draft of the greeting, then a question to the manager about it, then on to the next.
        const greeting = editorRow(page, TYPO);
        await typeTranslation(page, greeting, TASK_STRINGS.greeting.fr);
        await saveWithKeyboard(page, FRENCH, "greeting", TASK_STRINGS.greeting.fr);
        await postComment(page, greeting, QUESTION, MANAGER);
        await skipRow(page, TYPO);
      };

      const germanWork = async () => {
        for (const key of TASK_KEYS) await translateTaskString(de, GERMAN, key);
      };

      await Promise.all([frenchWork(), germanWork()]);

      // German and French never clashed: each language kept its own text.
      const german = await readTexts(GERMAN);
      for (const key of TASK_KEYS) {
        expect(german[key], key).toEqual({ text: TASK_STRINGS[key].de, status: "draft" });
      }

      // The question reached the manager.
      const [question] = await db
        .select()
        .from(schema.projectTranslationComments)
        .where(eq(schema.projectTranslationComments.translationKeyId, keyIds.greeting!));
      expect(question).toMatchObject({
        authorUserId: fr.userId,
        mentionedUserIds: [manager.userId],
        targetLocale: FRENCH,
      });
      await vi.waitFor(async () => {
        expect(await readNotifications(project.projectId)).toContainEqual(
          expect.objectContaining({
            type: "mentioned",
            recipientUserId: manager.userId,
            actorUserId: fr.userId,
            translationCommentId: question!.id,
          }),
        );
      }, SAVED);

      // Bad turn: the manager locks the string FR is typing in. The save is refused and the
      // draft kept; after the unlock the same draft saves.
      const { page } = fr;
      const cancel = editorRow(page, TASK_STRINGS.button_cancel.source);
      await typeTranslation(page, cancel, TASK_STRINGS.button_cancel.fr);
      await openRelease(manager.page);
      const managerRow = editorRow(manager.page, TASK_STRINGS.button_cancel.source);
      await chooseStringAction(manager.page, managerRow, contentEditorLockedStringMessages.lock);
      await vi.waitFor(
        async () =>
          expect(await readLockedKeyIds(project.projectId, FRENCH)).toContain(keyIds.button_cancel),
        SAVED,
      );
      const [refusal] = await Promise.all([
        page.waitForResponse(isTranslationSave),
        page.keyboard.press("ControlOrMeta+KeyS"),
      ]);
      expect(refusal.status()).toBe(409);
      expect(await refusal.json()).toMatchObject({ error: "cat_segment_locked" });
      expect(await targetText(cancel)).toBe(TASK_STRINGS.button_cancel.fr);
      expect((await readTexts(FRENCH)).button_cancel).toBeUndefined();
      await managerRow
        .getByRole("button", { name: uiText(contentEditorLockedStringMessages.unlockTooltip) })
        .click();
      await vi.waitFor(
        async () =>
          expect(await readLockedKeyIds(project.projectId, FRENCH)).not.toContain(
            keyIds.button_cancel,
          ),
        SAVED,
      );
      await targetBox(cancel).click();
      await saveWithKeyboard(page, FRENCH, "button_cancel", TASK_STRINGS.button_cancel.fr);

      // The rest of the task.
      for (const key of [
        "button_save",
        "files_count",
        "members_count",
        "days_left",
        "role_label",
        "status_notice",
      ] as const) {
        await translateTaskString(fr, FRENCH, key);
      }

      const french = await readTexts(FRENCH);
      for (const key of TASK_KEYS) {
        expect(french[key], key).toEqual({ text: TASK_STRINGS[key].fr, status: "draft" });
      }
      // Each save is the translator's, written by hand.
      for (const key of TASK_KEYS) {
        const revisions = await readLocaleRevisions(keyIds[key]!, FRENCH);
        expect(revisions.at(-1), key).toMatchObject({
          actorUserId: fr.userId,
          actorKind: "user",
          provenance: "manual",
          text: TASK_STRINGS[key].fr,
        });
      }
    },
  );

  step(
    "5. the manager answers, fixes the source typo, and FR's row shows source changed",
    async () => {
      const { project, manager, fr } = w();
      const { page } = manager;
      await openRelease(page);
      await openRow(editorRow(page, TYPO));
      await replyAndResolve(page, QUESTION, ANSWER);
      await vi.waitFor(async () => {
        expect(await readNotifications(project.projectId)).toContainEqual(
          expect.objectContaining({
            type: "comment",
            recipientUserId: fr.userId,
            actorUserId: manager.userId,
          }),
        );
      }, SAVED);

      await editSourceText(page, FIXED);
      await vi.waitFor(async () => {
        const greeting = (await readKeys(project.projectId)).find((row) => row.key === "greeting");
        expect(greeting?.sourceText).toBe(FIXED);
      }, SAVED);
      for (const locale of LANGUAGES) {
        const rows = await readLocaleTranslations(project.projectId, locale);
        expect(rows.greeting, locale).toMatchObject({ sourceOutdated: true, status: "draft" });
      }

      // FR sees the row under Source changed.
      await openTask(fr, FRENCH);
      await filterQueue(
        fr.page,
        contentEditorQueueFilterCategoryMessages.status,
        uiText(contentEditorQueuePanelMessages.filterSourceChanged),
      );
      await expectQueueRows(fr.page, [FIXED]);
    },
  );

  step("6. FR fixes the string and marks the task done; the reviewer is told", async () => {
    const { project, fr, reviewer, manager } = w();
    await openTask(fr, FRENCH);
    await filterQueue(
      fr.page,
      contentEditorQueueFilterCategoryMessages.status,
      uiText(contentEditorQueuePanelMessages.filterSourceChanged),
    );
    const greeting = editorRow(fr.page, FIXED);
    await typeTranslation(fr.page, greeting, `${TASK_STRINGS.greeting.fr} !`);
    await saveWithKeyboard(fr.page, FRENCH, "greeting", `${TASK_STRINGS.greeting.fr} !`);
    expect((await readLocaleTranslations(project.projectId, FRENCH)).greeting).toMatchObject({
      sourceOutdated: false,
    });

    await markTaskDone(fr.page, taskRef(FRENCH));
    await vi.waitFor(
      async () => expect((await readJob(w().tasks[FRENCH].taskId))?.status).toBe("succeeded"),
      SAVED,
    );
    expect((await readJob(w().reviewTaskId))?.status).toBe("queued");

    await runCron("job-change-events");
    expect((await readJob(w().reviewTaskId))?.status).toBe("waiting_for_review");
    const notices = await readNotifications(project.projectId);
    expect(notices).toContainEqual(
      expect.objectContaining({
        type: "job_opened",
        recipientUserId: reviewer.userId,
        jobId: w().reviewTaskId,
      }),
    );
    // The person who marked it done is not told about their own task; the manager who made it is.
    expect(
      notices.filter(
        (notice) => notice.type === "job_completed" && notice.recipientUserId === fr.userId,
      ),
    ).toEqual([]);
    expect(notices).toContainEqual(
      expect.objectContaining({
        type: "job_completed",
        recipientUserId: manager.userId,
        jobId: w().tasks[FRENCH].taskId,
      }),
    );
  });

  step("8. the reviewer edits, sends back, races DE, and bulk-approves the rest", async () => {
    const { project, reviewer, fr, de, keyIds } = w();
    const { page } = reviewer;

    // An imported French translation that drops its placeholder: Must fix.
    await db.insert(schema.projectTranslations).values({
      organizationId: project.organizationId,
      projectId: project.projectId,
      translationKeyId: keyIds[PROMO.key]!,
      targetLocale: FRENCH,
      text: PROMO_BROKEN_FR,
      status: "needs_review",
    });

    // Not approved and tagged for the release.
    await openRelease(page);
    await filterQueue(
      page,
      contentEditorQueueFilterCategoryMessages.status,
      uiText(contentEditorQueuePanelMessages.filterNeedsReview),
    );
    await filterByTag(page, TAG);
    const notApproved = Object.entries(await readTexts(FRENCH)).filter(
      ([key, row]) => key in SOURCE_JSON && row.status !== "approved" && row.text.trim() !== "",
    );
    await vi.waitFor(
      async () => expect(await page.locator("[data-segment-row]").count()).toBe(notApproved.length),
      SAVED,
    );

    // Edits one and approves it.
    const upgrade = editorRow(page, TASK_STRINGS.button_upgrade.source);
    const edited = "Passer au Pro";
    await typeTranslation(page, upgrade, edited);
    await approveButton(upgrade).click();
    await vi.waitFor(async () => {
      expect(
        (await readLocaleTranslations(project.projectId, FRENCH)).button_upgrade,
      ).toMatchObject({ text: edited, status: "approved", reviewedByUserId: reviewer.userId });
    }, SAVED);
    const upgradeAuthors = (await readLocaleRevisions(keyIds.button_upgrade!, FRENCH))
      .map((revision) => revision.actorUserId)
      .filter(Boolean);
    expect(upgradeAuthors).toContain(fr.userId);
    expect(upgradeAuthors.at(-1)).toBe(reviewer.userId);

    // Sends one back: a comment that mentions FR. There is no reject action; the status stays.
    const sendBack = "Please use the longer label here.";
    await postComment(
      page,
      editorRow(page, TASK_STRINGS.button_save.source),
      sendBack,
      TRANSLATOR_FR,
    );
    await commentThread(page, sendBack).waitFor({ timeout: UI_TIMEOUT });
    await vi.waitFor(async () => {
      expect(await readNotifications(project.projectId)).toContainEqual(
        expect.objectContaining({
          type: "mentioned",
          recipientUserId: fr.userId,
          actorUserId: reviewer.userId,
        }),
      );
    }, SAVED);
    expect((await readTexts(FRENCH)).button_save?.status).toBe("draft");

    // Bulk-approves the rest in French, leaving out the string sent back. The Must fix row is
    // refused and counted as failed.
    const approved = await approveRemaining(page, "json", FRENCH, {
      tag: TAG,
      leaveOut: [TASK_STRINGS.button_save.source],
    });
    await vi.waitFor(async () => {
      const french = await readLocaleTranslations(project.projectId, FRENCH);
      for (const key of approved ?? []) {
        expect(french[key]?.status, key).toBe(key === PROMO.key ? "needs_review" : "approved");
      }
      expect(french.button_save?.status).toBe("draft");
      expect(french[PROMO.key]?.text).toBe(PROMO_BROKEN_FR);
    }, SAVED);

    // Bad turn: a string whose source changed is approved, in German; the flag clears.
    await openRelease(page, "json", GERMAN);
    const germanGreeting = editorRow(page, FIXED);
    await openRow(germanGreeting);
    await approveButton(germanGreeting).click();
    await vi.waitFor(async () => {
      expect((await readLocaleTranslations(project.projectId, GERMAN)).greeting).toMatchObject({
        status: "approved",
        sourceOutdated: false,
        reviewedByUserId: reviewer.userId,
      });
    }, SAVED);

    // Bad turn: the reviewer and a translator save the same string at once. French's task is done,
    // so the translator is DE, whose task is open. The first save wins; the second is refused as
    // stale, with a message. After a reload the second person saves again: both are in the
    // history, and the last save wins.
    const raceKey = "role_label";
    const racing = TASK_STRINGS[raceKey].source;
    const reviewerText = "{role, select, admin {Admin} other {Mitglied}}";
    const deText = "{role, select, admin {Verwaltung} other {Mitglied}}";
    await openTask(de, GERMAN);
    await typeTranslation(page, editorRow(page, racing), reviewerText);
    await typeTranslation(de.page, editorRow(de.page, racing), deText);
    const [first, second] = await Promise.all([
      page.waitForResponse(isTranslationSave),
      de.page.waitForResponse(isTranslationSave),
      page.keyboard.press("ControlOrMeta+KeyS"),
      de.page.keyboard.press("ControlOrMeta+KeyS"),
    ]);
    expect([first.status(), second.status()].sort()).toEqual([200, 409]);
    const reviewerWon = first.status() === 200;
    const [winner, loser] = reviewerWon ? [reviewer, de] : [de, reviewer];
    const [winnerText, loserText] = reviewerWon ? [reviewerText, deText] : [deText, reviewerText];
    expect(await (reviewerWon ? second : first).json()).toMatchObject({ error: "stale_base" });
    await loser.page
      .getByText(uiText(useContentEditorMutationsMessages.translationChangedSinceLoaded))
      .first()
      .waitFor({ timeout: UI_TIMEOUT });
    expect((await readTexts(GERMAN))[raceKey]?.text).toBe(winnerText);
    if (loser === de) await openTask(de, GERMAN);
    else await openRelease(page, "json", GERMAN);
    await typeTranslation(loser.page, editorRow(loser.page, racing), loserText);
    await saveWithKeyboard(loser.page, GERMAN, raceKey, loserText);
    const raceAuthors = (await readLocaleRevisions(keyIds[raceKey]!, GERMAN))
      .filter((revision) => revision.text === winnerText || revision.text === loserText)
      .map((revision) => [revision.actorUserId, revision.text]);
    expect(raceAuthors).toEqual([
      [winner.userId, winnerText],
      [loser.userId, loserText],
    ]);
  });

  step(
    "9. the manager renames the product in French across both files, then undoes one",
    async () => {
      const { manager } = w();
      const { page } = manager;
      const germanBefore = await readTexts(GERMAN);
      const frenchBefore = await readTexts(FRENCH);

      await openRelease(page);
      const dialog = await openFindReplace(page);
      const preview = await runFind(page, dialog, {
        find: PRODUCT,
        replace: RENAMED,
        matchCase: true,
        wholeWord: true,
        scope: "allFiles",
      });
      expect(preview.status).toBe(200);
      const matchedKeys = new Set(preview.body.matches.map((match) => match.key));
      // Both files are in scope.
      expect([...matchedKeys].some((key) => key.startsWith("md."))).toBe(true);
      expect([...matchedKeys].some((key) => !key.startsWith("md."))).toBe(true);
      await replaceAll(page, dialog, preview.body.matches.length);
      await page.keyboard.press("Escape");

      await vi.waitFor(async () => {
        const french = await readTexts(FRENCH);
        expect(french.plain_01?.text).toBe(
          ai(FRENCH, PLAIN_STRINGS.plain_01!.replace(PRODUCT, RENAMED)),
        );
      }, SAVED);
      const frenchAfter = await readTexts(FRENCH);
      for (const [key, before] of Object.entries(frenchBefore)) {
        if (!before.text.includes(PRODUCT) || !matchedKeys.has(key)) continue;
        // A changed translation waits for review again, approved or not.
        expect(frenchAfter[key], key).toMatchObject({ status: "draft" });
        expect(frenchAfter[key]?.text, key).toContain(RENAMED);
      }
      // German is left alone.
      expect(await readTexts(GERMAN)).toEqual(germanBefore);

      // The mistake: the product name in the status notice's markup is a brand mark. Restore the
      // version before the replace from the string's activity.
      const notice = editorRow(page, TASK_STRINGS.status_notice.source);
      await chooseStringAction(page, notice, contentEditorSegmentActionsMessages.activity);
      await page
        .getByRole("listitem")
        .filter({ hasText: TASK_STRINGS.status_notice.fr })
        .filter({ hasNotText: RENAMED })
        // The list shows a version's stored status: the reviewer's approved one.
        .filter({ hasText: "approved" })
        .first()
        .getByRole("button", { name: uiText(contentEditorSegmentRevisionsMessages.restore) })
        .click({ timeout: UI_TIMEOUT });
      await page
        .getByText(uiText(contentEditorSegmentRevisionsMessages.restored))
        .waitFor({ state: "visible", timeout: UI_TIMEOUT });
      await vi.waitFor(async () => {
        expect((await readTexts(FRENCH)).status_notice).toEqual({
          text: TASK_STRINGS.status_notice.fr,
          status: "needs_review",
        });
      }, SAVED);

      // The manager approves the release again, in both files and both languages. The string sent
      // back and the Must fix row stay out.
      for (const [file, locale] of [
        ["json", FRENCH],
        ["doc", FRENCH],
        ["json", GERMAN],
        ["doc", GERMAN],
      ] as const) {
        await approveRemaining(page, file, locale, {
          leaveOut: file === "json" && locale === FRENCH ? [TASK_STRINGS.button_save.source] : [],
        });
      }
      await vi.waitFor(async () => {
        for (const locale of LANGUAGES) {
          for (const [key, row] of Object.entries(await readTexts(locale))) {
            const waiting = locale === FRENCH && (key === "button_save" || key === PROMO.key);
            if (waiting) expect(row.status, `${locale} ${key}`).not.toBe("approved");
            else expect(row.status, `${locale} ${key}`).toBe("approved");
          }
        }
      }, SAVED);
    },
  );

  step("10. downloads both files in both languages with approved strings intact", async () => {
    const { project, manager, keyIds } = w();
    const { page } = manager;
    await openFilesPage(page, project, JSON_NAME);

    for (const locale of LANGUAGES) {
      const json = await downloadApprovedTranslations(page, JSON_NAME, locale);
      const downloaded = JSON.parse(json.content.toString("utf8")) as Record<string, string>;
      expect(downloaded, locale).toEqual(await expectedJsonDownload(locale));
      // Locked strings are unchanged; placeholders, plurals and markup are intact.
      for (const [key, source] of Object.entries(LEGAL)) expect(downloaded[key]).toBe(source);
      for (const key of [
        "invoice_due",
        "licences_used",
        ...PLURAL_KEYS,
        "status_notice",
      ] as const) {
        const tokens = (text: string) =>
          (text.match(/\{\w+\}|<\/?[a-z][^>]*>|\{\w+, plural,/g) ?? []).sort();
        expect(tokens(downloaded[key]!), `${locale} ${key}`).toEqual(
          tokens(TASK_STRINGS[key].source),
        );
      }

      const doc = await downloadApprovedTranslations(page, DOC_NAME, locale);
      const paragraphs = doc.content
        .toString("utf8")
        .trim()
        .split(/\n{2,}/);
      expect(paragraphs, locale).toHaveLength(DOC_PARAGRAPHS.length);
      const docTexts = await readLocaleTranslations(project.projectId, locale);
      const docKeys = Object.fromEntries(
        (await readKeys(project.projectId))
          .filter((row) => row.key.startsWith("md."))
          .map((row) => [row.sourceText, row.key]),
      );
      for (const [index, source] of DOC_PARAGRAPHS.entries()) {
        const row = docTexts[docKeys[source]!];
        const expected = row?.status === "approved" ? row.text : source;
        expect(paragraphs[index], `${locale} paragraph ${index + 1}`).toContain(expected);
      }
      expect(paragraphs[0]!.startsWith("# ")).toBe(true);
    }

    // The activity log tells the greeting's story in order.
    await vi.waitFor(async () => {
      const events = (await readStringEvents(keyIds.greeting!)).map((event) => event.eventType);
      expect(events).toContain("string_segment_translation_updated");
      expect(events).toContain("string_segment_approved");
      expect(events.indexOf("string_segment_translation_updated")).toBeLessThan(
        events.lastIndexOf("string_segment_approved"),
      );
    }, BACKGROUND_WORK);
  });
});
