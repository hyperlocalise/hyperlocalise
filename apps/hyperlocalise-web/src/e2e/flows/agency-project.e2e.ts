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
 * HL-2048: one project given to an agency, from the estimate to what each freelancer is owed. The
 * company prices and quotes the job, the agency's lead hands its two tasks to two freelancers, a
 * string is sent back, the source changes halfway, and the agency leaves at the end. The other
 * flows test these parts alone; this one checks that the money agrees with the work after all of
 * them. Each step is its own test, and a failed step skips the ones after it.
 *
 * The amounts are worked out here from the strings and the rate cards, never read from the app. The
 * work is done on two days: each day's saves are moved back once done, so the report can be asked
 * for one day alone. The scheduled jobs that open tasks and record work cover every workspace, so
 * this flow runs on its own (`SERIAL_FLOWS`).
 */
import { eq } from "drizzle-orm";
import type { Page } from "playwright";
import { afterAll, describe, expect, it, vi } from "vite-plus/test";
import * as XLSX from "xlsx";

import { jobDetailTaskViewMessages } from "@/packages/jobs/viewing-jobs/job-detail-task-view.messages";
import { contributorsTabMessages } from "@/packages/reports/reading-reports/contributors-tab.messages";
import { costEstimateTabMessages } from "@/packages/reports/reading-reports/cost-estimate-tab.messages";
import { quoteDialogMessages } from "@/packages/reports/pricing-work/quote-dialog.messages";
import { db, schema } from "@/lib/database/client";
import type { MatchBucket } from "@/packages/reports/measuring-work/match-bands";

import { e2eUrl, organizationPath } from "../constants";
import {
  getE2ePage,
  loginAsAdmin,
  loginAsIdentity,
  openDialog,
  openPage,
  useE2eBrowser,
  waitForSettledPage,
} from "../fixtures/browser";
import { ACCESS_CHANGE, openSecondBrowser, REFUSED_STATUSES } from "../helpers/access-fixture";
import {
  approveTranslation,
  editorRow,
  forgetEditorTips,
  openContentEditor,
  SAVED,
  skipEditorIntroduction,
  typeTranslation,
  readUploadedFile,
} from "../helpers/content-editor-fixture";
import {
  handTaskTo,
  markTaskDone,
  readLocaleTranslations,
  readNotifications,
  saveOpenRow,
  sendBackString,
  taskPath,
} from "../helpers/editor-actions";
import type { EmulatorIdentity } from "../helpers/emulator-identity";
import { downloadWith } from "../helpers/glossary-interchange-fixture";
import {
  provisionNativeProjectFixture,
  type NativeProjectFixture,
} from "../helpers/issue-sheet-fixture";
import { readJob } from "../helpers/job-page-fixture";
import {
  addTeammate,
  claimStepForTeam,
  openNewTemplate,
  readChain,
  saveTemplateDialog,
  startWithoutAi,
  type Teammate,
  readTemplate,
} from "../helpers/job-template-fixture";
import { attachMemory, seedMemory, seedMemoryEntries } from "../helpers/library-fixture";
import { expectKeptOut, openMembersPage, readMembership, removeMember } from "../helpers/members";
import {
  announceChanges,
  expectOwner,
  requestAs,
  type PersonTask,
} from "../helpers/person-task-fixture";
import {
  downloadApprovedTranslations,
  openFilesPage,
  uploadFileInBrowser,
  waitForImport,
} from "../helpers/project-files";
import {
  addRateCards,
  openTaskReport,
  priceTask,
  type RateCard,
} from "../helpers/rate-card-fixture";
import {
  captureWork,
  downloadPaid,
  expectFigure,
  moveTodayTo,
  openReport,
  readEstimateTable,
  readPaidTable,
  readSavesSince,
  startReporting,
  utcDay,
  waitForTaskAnalysis,
  type PaidLine,
} from "../helpers/reporting-fixture";
import { uiText } from "../helpers/ui-text";
import { makeVendorTeamManager, moveToVendorTeam } from "../helpers/vendor-task-fixture";

const REPORTS_ENABLED = process.env.E2E_REPORTS_ENABLED === "1";

const STEP_TIMEOUT = 300_000;
const UI_TIMEOUT = 30_000;
/** The editor renders only the rows on screen: a tall window shows them all. */
const TALL_WINDOW = { width: 1280, height: 4_000 };
const ENGLISH = "en-US";
const FRENCH = "fr-FR";
const TEMPLATE = "Agency post-edit and proofread";

// ---------------------------------------------------------------------------------------------
// The job: its strings, and what they pay
// ---------------------------------------------------------------------------------------------

const BOOKING = "booking.json";
/** A file the company keeps to itself, which is in no task. */
const INTERNAL = "internal.json";
const INTERNAL_STRING = "Not for the agency";

/** The strings of the job, with their words and how well the memory matches them. */
const STRINGS = {
  confirm: { source: "Confirm your booking", words: 3, band: "100" },
  ticket: { source: "Print the blue ticket", words: 4, band: "75-84" },
  seats: { source: "Choose two seats near the window", words: 6, band: "new" },
  refund: { source: "Refunds take five working days", words: 5, band: "new" },
  delay: { source: "Your train is running late", words: 5, band: "new" },
} as const satisfies Record<string, { source: string; words: number; band: MatchBucket }>;

type Key = keyof typeof STRINGS;
const KEYS = Object.keys(STRINGS) as Key[];

/** What `delay` says after the first day. It is new work: other words, and no match. */
const NEW_DELAY = {
  source: "Trains to the coast are cancelled today",
  words: 7,
  band: "new",
} as const;

const MEMORY = {
  [STRINGS.confirm.source]: "Confirmez votre réservation",
  "Print the grey ticket": "Imprimez le billet gris",
};

/** The first French of each string, by the post-editor. */
const FIRST_FRENCH: Record<Key, string> = {
  confirm: "Confirmez votre réservation",
  ticket: "Imprimez le billet bleu",
  seats: "Choisissez deux sièges",
  refund: "Les remboursements prennent cinq jours ouvrés",
  delay: "Votre train est en retard",
};
const REASON = "“Near the window” is missing.";
const FIXED_SEATS = "Choisissez deux sièges près de la fenêtre";
const POST_EDITED_DELAY = "Les trains vers la côte sont annulés ce jour";
const PROOFREAD_DELAY = "Les trains vers la côte sont annulés aujourd’hui";
const FINAL_FRENCH: Record<Key, string> = {
  ...FIRST_FRENCH,
  seats: FIXED_SEATS,
  delay: PROOFREAD_DELAY,
};

const POST_EDIT_CARD = { name: "Agency post-edit", ratePerWord: "0.20" } satisfies RateCard;
const PROOFREAD_CARD = { name: "Agency proofread", ratePerWord: "0.10" } satisfies RateCard;
/** What a card pays for matched words, in percent of its rate. New words pay all of it. */
const PAID_PERCENT = { "100": 10, "75-84": 50 } as const;

type Work = { words: number; band: MatchBucket };

const wordsOf = (work: readonly Work[]) => work.reduce((sum, { words }) => sum + words, 0);

/** What this work pays with a card, in US dollars. Counted in whole cents, so it adds up exactly. */
function payFor(work: readonly Work[], { ratePerWord }: RateCard) {
  const cents = work.reduce((sum, { words, band }) => {
    const percent = band === "100" || band === "75-84" ? PAID_PERCENT[band] : 100;
    return sum + (words * Number(ratePerWord) * 100 * percent) / 100;
  }, 0);
  return Math.round(cents) / 100;
}

const stringsOf = (keys: readonly Key[]): Work[] => keys.map((key) => STRINGS[key]);
const dollars = (amount: number) => `$${amount.toFixed(2)}`;
/** Adds amounts without the error of adding fractions. */
const addUp = (amounts: readonly number[]) =>
  Math.round(amounts.reduce((sum, amount) => sum + amount * 100, 0)) / 100;

/** 23 words: 3 x 10%, 4 x 50% and 16 at the full rate, so $3.66 and $1.83. */
const ESTIMATE = [POST_EDIT_CARD, PROOFREAD_CARD].map((card) => ({
  pricedBy: uiText(costEstimateTabMessages.pricedByCell, {
    card: card.name,
    sources: uiText(costEstimateTabMessages.pricedBy_task),
  }),
  words: wordsOf(stringsOf(KEYS)),
  costUsd: payFor(stringsOf(KEYS), card),
}));

const sourceFile = (delay: string) => ({
  ...Object.fromEntries(KEYS.map((key) => [key, STRINGS[key].source])),
  delay,
});

// ---------------------------------------------------------------------------------------------
// People
// ---------------------------------------------------------------------------------------------

type Person = Teammate & { page: Page; close: () => Promise<void> };

type World = {
  admin: EmulatorIdentity;
  project: NativeProjectFixture;
  teamName: string;
  lead: Person;
  postEditor: Person;
  proofreader: Person;
  reviewer: Person;
  postEdit: PersonTask;
  proofread: PersonTask;
};

let world: World | undefined;

function w() {
  if (!world) throw new Error("The workspace was not set up");
  return world;
}

/** Signs a person in on their own browser, so everyone stays signed in. */
async function signInOwnBrowser(teammate: Teammate): Promise<Person> {
  const { page, close } = await openSecondBrowser(getE2ePage());
  await page.setViewportSize(TALL_WINDOW);
  await loginAsIdentity(page, teammate.identity);
  return { ...teammate, page, close };
}

const taskRef = (task: PersonTask) => ({
  organizationSlug: w().project.organizationSlug,
  projectId: w().project.projectId,
  taskId: task.id,
});

async function readTask(taskId: string): Promise<PersonTask> {
  const { title } = await readJob(taskId);
  return { id: taskId, title: title! };
}

async function upload(name: string, strings: Record<string, string>) {
  const { project } = w();
  await waitForImport(project.projectId, name, undefined, () =>
    uploadFileInBrowser(getE2ePage(), project, {
      name,
      mimeType: "application/json",
      content: `${JSON.stringify(strings, null, 2)}\n`,
    }),
  );
}

// ---------------------------------------------------------------------------------------------
// The agency's work
// ---------------------------------------------------------------------------------------------

/**
 * Opens a freelancer's task in the editor with every string of it. The first visit offers a layout
 * and a tour, which cover the strings.
 */
async function openTaskStrings(person: Person, task: PersonTask) {
  const { project } = w();
  const query = new URLSearchParams({ queueFilter: "all", targetLocale: FRENCH });
  await person.page.goto(
    e2eUrl(`${taskPath(project.organizationSlug, project.projectId, task.id)}/strings?${query}`),
    { waitUntil: "domcontentloaded", timeout: 60_000 },
  );
}

const rowOf = ({ page }: Person, key: Key) => editorRow(page, STRINGS[key].source);

async function expectTranslation(
  key: Key,
  expected: { text: string; status: "draft" | "approved" | "rejected" | "needs_review" },
) {
  await vi.waitFor(async () => {
    const saved = await readLocaleTranslations(w().project.projectId, FRENCH);
    expect(saved[key]).toMatchObject(expected);
  }, SAVED);
}

async function saveDraft(person: Person, source: string, key: Key, text: string) {
  const row = editorRow(person.page, source);
  await typeTranslation(person.page, row, text);
  await saveOpenRow(person.page, row);
  await expectTranslation(key, { text, status: "draft" });
}

/** Marks a freelancer's task done, and has the scheduled job open what waits for it. */
async function finishTask(person: Person, task: PersonTask) {
  await markTaskDone(person.page, taskRef(task));
  await vi.waitFor(async () => {
    expect((await readJob(task.id)).status).toBe("succeeded");
  }, SAVED);
  await announceChanges([w().postEdit, w().proofread]);
}

// ---------------------------------------------------------------------------------------------
// What the agency sees, and what the company pays
// ---------------------------------------------------------------------------------------------

const isMyJobs = (url: URL) =>
  url.pathname.endsWith(`/org/${w().project.organizationSlug}/my-jobs`);

async function openMyJobs({ page }: Person) {
  await openPage(page, organizationPath(w().project.organizationSlug, "/my-jobs"), "page-my-jobs");
  await waitForSettledPage(page);
}

/** A task's name in a list, which leaves out when a template made it. */
const listedName = ({ title }: PersonTask) => title.split(" · ")[0]!;

/** Expects My jobs and go-svc to show this freelancer one task, and to refuse the other's. */
async function expectOnlyTask(person: Person, own: PersonTask, other: PersonTask) {
  const { project } = w();
  const { page } = person;
  await openMyJobs(person);
  await page.getByText(listedName(own)).first().waitFor({ state: "visible", timeout: UI_TIMEOUT });
  expect(await page.getByText(listedName(other)).count()).toBe(0);
  const list = await requestAs(person, "GET", "/jobs?relationship=assigned");
  expect(list.status).toBe(200);
  expect((list.body as { jobs: { id: string }[] }).jobs.map(({ id }) => id)).toEqual([own.id]);
  expect((await requestAs(person, "GET", `/jobs/${other.id}`)).status).toBe(404);
  await page.goto(e2eUrl(taskPath(project.organizationSlug, project.projectId, other.id)), {
    waitUntil: "domcontentloaded",
    timeout: 60_000,
  });
  await page.waitForURL(isMyJobs, { timeout: UI_TIMEOUT });
}

/** The name of anything in an answer that would tell what work pays. */
const MONEY = /rate|cost|price|pricing|usd|budget|spent/i;

function moneyIn(value: unknown): string[] {
  if (Array.isArray(value)) return value.flatMap(moneyIn);
  if (value === null || typeof value !== "object") return [];
  return Object.entries(value).flatMap(([name, inner]) => [
    ...(MONEY.test(name) ? [name] : []),
    ...moneyIn(inner),
  ]);
}

/** Expects a person of the agency to see no rate, budget or cost, of theirs or anyone's. */
async function expectNoMoney(person: Person, task: PersonTask) {
  const { project } = w();
  const { page } = person;
  await openPage(
    page,
    taskPath(project.organizationSlug, project.projectId, task.id),
    "page-job-detail",
  );
  // The heading alone would show before the parts of the page that depend on who reads it.
  await page.getByText(task.title).first().waitFor({ state: "visible", timeout: UI_TIMEOUT });
  await waitForSettledPage(page);
  const reportTab = page.getByRole("tab", { name: uiText(jobDetailTaskViewMessages.reportTab) });
  expect(await reportTab.count()).toBe(0);
  const shown = await page.getByTestId("page-job-detail").innerText();
  expect(shown).not.toContain("$");
  expect(shown).not.toContain(POST_EDIT_CARD.name);
  expect(shown).not.toContain(PROOFREAD_CARD.name);

  await page.goto(e2eUrl(organizationPath(project.organizationSlug, "/reports")), {
    waitUntil: "domcontentloaded",
    timeout: 60_000,
  });
  await page.waitForURL(isMyJobs, { timeout: UI_TIMEOUT });

  for (const path of [
    `cost-estimate?jobIds=${task.id}`,
    "rate-cards",
    "budgets",
    "costs",
    "contributors",
    "contributors?format=csv",
    "settings",
    `tasks/${task.id}/report`,
  ]) {
    const { status } = await requestAs(person, "GET", `/reports/${path}`);
    expect(status, `${person.displayName} reads ${path}`).toBe(403);
  }
  for (const path of [`/jobs/${task.id}`, "/jobs?relationship=assigned"]) {
    const { status, body } = await requestAs(person, "GET", path);
    expect(status, path).toBe(200);
    expect(moneyIn(body), path).toEqual([]);
  }
}

/** Expects Contributors to say this of the days between, on the page, in its CSV and in total. */
async function expectPaid(
  { from, to }: { from: string; to: string },
  expected: readonly PaidLine[],
) {
  const page = getE2ePage();
  await openReport(page, w().project.organizationSlug, "contributors", {
    // Post-edits and proofreads are both reviews. The report opens on translations.
    step: "review",
    range: "custom",
    from,
    to,
  });
  const lines = [...expected].sort((left, right) => (left.person < right.person ? -1 : 1));
  expect(await readPaidTable(page)).toEqual(lines);
  expect(await downloadPaid(page)).toEqual(lines);
  await expectFigure(
    page,
    uiText(contributorsTabMessages.spent),
    dollars(addUp(expected.map(({ spentUsd }) => spentUsd))),
  );
}

const FIRST_DAY = 2;
const SECOND_DAY = 1;

/** What each person finished in all, worked out from their tasks. */
function wholeProject(): PaidLine[] {
  const { postEditor, proofreader, reviewer } = w();
  // Both did every string of the job, `delay` twice: each of its texts is paid once per task.
  // 30 words: $5.06 and $2.53, so $7.59 in all.
  const work = [...stringsOf(KEYS), NEW_DELAY];
  const words = wordsOf(work);
  return [
    { person: postEditor.displayName, finished: words, spentUsd: payFor(work, POST_EDIT_CARD) },
    { person: proofreader.displayName, finished: words, spentUsd: payFor(work, PROOFREAD_CARD) },
    // The company's own reviewer has no task, so no rate card pays them.
    { person: reviewer.displayName, finished: NEW_DELAY.words, spentUsd: 0 },
  ];
}

const WHOLE_PROJECT_DAYS = () => ({ from: utcDay(FIRST_DAY), to: utcDay(SECOND_DAY) });

// ---------------------------------------------------------------------------------------------
// Steps
// ---------------------------------------------------------------------------------------------

let failedStep: string | undefined;

/** The runner saves the shared page when a test fails. This saves everyone else's, next to it. */
async function screenshotEveryone(stepName: string) {
  if (!world) return;
  const folder = `test-results/e2e/agency-project-people/${stepName.replace(/[^\w.-]+/g, "-")}`;
  const { lead, postEditor, proofreader, reviewer } = world;
  for (const [who, { page }] of Object.entries({ lead, postEditor, proofreader, reviewer })) {
    await page.screenshot({ path: `${folder}/${who}.png` }).catch(() => undefined);
  }
}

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
        await screenshotEveryone(name);
        throw error;
      }
    },
    STEP_TIMEOUT,
  );
}

// Each step works on what the step before left, so a step cannot run again on its own.
describe.skipIf(!REPORTS_ENABLED)(
  "an agency project from estimate to payment",
  { retry: 0 },
  () => {
    useE2eBrowser();

    afterAll(async () => {
      for (const person of [world?.lead, world?.postEditor, world?.proofreader, world?.reviewer]) {
        await person?.close();
      }
    });

    // @journey people.agency
    step(
      "0. sets up a company with a reviewer, and an agency of a lead and two freelancers",
      async () => {
        const page = getE2ePage();
        await page.context().clearCookies();
        const admin = await loginAsAdmin(page);
        const project = await provisionNativeProjectFixture(admin, "Trains", {
          sourceLocale: ENGLISH,
          targetLocales: [FRENCH],
        });
        const { organizationId } = project;
        await db
          .update(schema.projects)
          .set({ approvedTranslationsOnSourceChange: "needs_review" })
          .where(eq(schema.projects.id, project.projectId));
        const memory = await seedMemory(organizationId);
        await seedMemoryEntries(memory.id, MEMORY);
        await attachMemory(project, memory.id);
        await startReporting(organizationId);

        const add = (role: "reviewer" | "translator", firstName: string, lastName: string) =>
          addTeammate(admin, organizationId, role, { firstName, lastName }).then(signInOwnBrowser);
        const lead = await add("reviewer", "Lea", "Lead");
        const postEditor = await add("translator", "Paul", "Posteditor");
        const proofreader = await add("reviewer", "Petra", "Proofreader");
        const reviewer = await add("reviewer", "Rita", "Reviewer");
        // After their first sign-in, which puts people in the workspace's own team.
        const team = await makeVendorTeamManager(lead.identity);
        await moveToVendorTeam(team.teamId, [postEditor.userId, proofreader.userId]);
        // The introduction of the editor shows on a first visit, which the account remembers.
        await forgetEditorTips(organizationId);
        const none: PersonTask = { id: "", title: "" };
        world = {
          admin,
          project,
          teamName: team.name,
          lead,
          postEditor,
          proofreader,
          reviewer,
          postEdit: none,
          proofread: none,
        };
      },
    );

    // @journey report.rates
    step("1. the manager uploads the files and adds the agency's rate cards", async () => {
      const page = getE2ePage();
      await upload(BOOKING, sourceFile(STRINGS.delay.source));
      await upload(INTERNAL, { plan: INTERNAL_STRING });
      await addRateCards(page, w().project.organizationSlug, {
        cards: [POST_EDIT_CARD, PROOFREAD_CARD],
        languages: { source: ENGLISH, target: FRENCH },
        paidPercent: PAID_PERCENT,
      });
    });

    // @journey start.template > assign.agency
    // @journey report.rates
    step(
      "2. the manager gives a post-edit and a proofread to the agency, and prices them",
      async () => {
        const page = getE2ePage();
        const { project, teamName } = w();
        const dialog = await openNewTemplate(page, project.organizationSlug, TEMPLATE);
        await startWithoutAi(dialog);
        await claimStepForTeam(page, dialog, 1, teamName);
        await claimStepForTeam(page, dialog, 2, teamName);
        await saveTemplateDialog(dialog);
        // Its steps are the whole job. The New job dialog would put a job of its own before them.
        const template = await readTemplate(project.organizationId);
        const file = await readUploadedFile(project.projectId, BOOKING);
        const applied = await requestAs(
          { identity: w().admin },
          "POST",
          `/job-templates/${template.id}/apply`,
          {
            projectId: project.projectId,
            sourceFileIds: [file.storedFileId],
          },
        );
        expect(applied.status, JSON.stringify(applied.body)).toBeLessThan(300);

        const chain = await vi.waitFor(async () => {
          const jobs = await readChain(project.projectId);
          expect(jobs.map(({ kind, status }) => [kind, status])).toEqual([
            ["proofread", "waiting_for_review"],
            ["proofread", "queued"],
          ]);
          return jobs;
        }, SAVED);
        w().postEdit = await readTask(chain[0]!.id);
        w().proofread = await readTask(chain[1]!.id);
        // Before any work: what people finish is paid at the rate their task has by then.
        await priceTask(page, project, w().postEdit.id, POST_EDIT_CARD.name);
        await priceTask(page, project, w().proofread.id, PROOFREAD_CARD.name);
      },
    );

    // @journey report.quote
    step("3. the manager estimates the job and creates the quote", async () => {
      const page = getE2ePage();
      const { project, postEdit, proofread } = w();
      await waitForTaskAnalysis([postEdit.id, proofread.id], KEYS.length);
      // Reports shows the strings of new tasks after its next scheduled run.
      await captureWork();
      const total = addUp(ESTIMATE.map(({ costUsd }) => costUsd));

      await openReport(page, project.organizationSlug, "estimate", {
        tasks: `${postEdit.id},${proofread.id}`,
      });
      await expectFigure(page, uiText(costEstimateTabMessages.estimatedCost), dollars(total));
      expect(await readEstimateTable(page)).toEqual(ESTIMATE);

      const quote = await openDialog(
        page,
        page.getByRole("button", { name: uiText(quoteDialogMessages.openQuote) }),
        uiText(quoteDialogMessages.title),
      );
      const { body } = await downloadWith(
        page,
        quote.getByRole("button", { name: uiText(quoteDialogMessages.downloadExcel) }),
      );
      const book = XLSX.read(body, { type: "buffer" });
      const rows = XLSX.utils.sheet_to_json<unknown[]>(book.Sheets[book.SheetNames[0]!]!, {
        header: 1,
      });
      const header = rows.find((row) => row[0] === "Language")!;
      const quoted = rows
        .filter((row) => row[0] === FRENCH)
        .map((row) => ({
          card: row[header.indexOf("Rate card")],
          words: row[header.indexOf("Units")],
          amount: row[header.indexOf("Amount")],
        }));
      expect(quoted).toHaveLength(ESTIMATE.length);
      expect(quoted).toEqual(
        expect.arrayContaining(
          [POST_EDIT_CARD, PROOFREAD_CARD].map((card, index) => ({
            card: card.name,
            words: ESTIMATE[index]!.words,
            amount: ESTIMATE[index]!.costUsd,
          })),
        ),
      );
      expect(rows.find((row) => row.includes("Total"))?.at(-1)).toBe(total);
    });

    // @journey assign.agency
    step(
      "4. the agency's lead hands each task to a freelancer, who sees only that one",
      async () => {
        const { lead, postEditor, proofreader, postEdit, proofread } = w();
        // Nobody has a task until the lead gives it to them.
        for (const freelancer of [postEditor, proofreader]) {
          const { body } = await requestAs(freelancer, "GET", "/jobs?relationship=assigned");
          expect(body).toMatchObject({ jobs: [] });
        }
        await handTaskTo(lead.page, taskRef(postEdit), postEditor.identity.email);
        await expectOwner(postEdit, postEditor);
        await handTaskTo(lead.page, taskRef(proofread), proofreader.identity.email);
        await expectOwner(proofread, proofreader);

        await expectOnlyTask(postEditor, postEdit, proofread);
        await expectOnlyTask(proofreader, proofread, postEdit);
      },
    );

    // @journey report.cost.hidden
    step(
      "5. nobody at the agency sees rates, budgets or costs, in the app or the API",
      async () => {
        const { project, lead, postEditor, proofreader, postEdit, proofread } = w();
        // The company sees the price where the agency must not.
        await openTaskReport(getE2ePage(), project, postEdit.id);
        await getE2ePage()
          .getByText(POST_EDIT_CARD.name)
          .first()
          .waitFor({ state: "visible", timeout: UI_TIMEOUT });

        await expectNoMoney(postEditor, postEdit);
        await expectNoMoney(proofreader, proofread);
        await expectNoMoney(lead, postEdit);
      },
    );

    // @journey edit.done
    step("6. the first freelancer post-edits every string and marks the task done", async () => {
      const { postEditor, postEdit, proofread } = w();
      await openTaskStrings(postEditor, postEdit);
      await skipEditorIntroduction(postEditor.page);
      await rowOf(postEditor, "confirm").waitFor({ state: "visible", timeout: UI_TIMEOUT });
      expect(await postEditor.page.getByText(INTERNAL_STRING).count()).toBe(0);
      for (const key of KEYS) {
        await saveDraft(postEditor, STRINGS[key].source, key, FIRST_FRENCH[key]);
      }
      expect((await readJob(proofread.id)).status).toBe("queued");
      await finishTask(postEditor, postEdit);
      expect((await readJob(proofread.id)).status).toBe("waiting_for_review");
    });

    // @journey review.approve > review.back
    step(
      "7. the second freelancer proofreads, and sends one string back with a reason",
      async () => {
        const { project, postEditor, proofreader, postEdit, proofread } = w();
        await openTaskStrings(proofreader, proofread);
        await skipEditorIntroduction(proofreader.page);
        const approved = KEYS.filter((key) => key !== "seats");
        for (const key of approved) {
          await approveTranslation(rowOf(proofreader, key));
          await expectTranslation(key, { text: FIRST_FRENCH[key], status: "approved" });
        }
        await sendBackString(proofreader.page, rowOf(proofreader, "seats"), REASON);
        await expectTranslation("seats", { text: FIRST_FRENCH.seats, status: "rejected" });

        // The post-edit opens again for its owner, who is told. The proofread stays open.
        await vi.waitFor(async () => {
          expect((await readJob(postEdit.id)).status).toBe("waiting_for_review");
        }, SAVED);
        expect(await readJob(postEdit.id)).toMatchObject({ ownerUserId: postEditor.userId });
        expect((await readJob(proofread.id)).status).toBe("waiting_for_review");
        expect(await readNotifications(project.projectId)).toContainEqual(
          expect.objectContaining({
            type: "sent_back",
            recipientUserId: postEditor.userId,
            actorUserId: proofreader.userId,
            jobId: postEdit.id,
          }),
        );

        // The first day ends here. The post-editor has saved `seats` once, and is paid for it once.
        await moveTodayTo(project.organizationId, {
          daysAgo: FIRST_DAY,
          approvals: approved.length,
        });
        await readSavesSince(project.organizationId, FIRST_DAY + 1);
        await captureWork();
        const day = utcDay(FIRST_DAY);
        await expectPaid({ from: day, to: day }, [
          {
            person: postEditor.displayName,
            finished: wordsOf(stringsOf(KEYS)),
            spentUsd: payFor(stringsOf(KEYS), POST_EDIT_CARD),
          },
          {
            person: proofreader.displayName,
            finished: wordsOf(stringsOf(approved)),
            spentUsd: payFor(stringsOf(approved), PROOFREAD_CARD),
          },
        ]);
      },
    );

    // @journey edit.work.source
    step("8. a source text changes while the agency is still working", async () => {
      await upload(BOOKING, sourceFile(NEW_DELAY.source));
      // Its French was approved. It now needs a person again; the other strings are as they were.
      await expectTranslation("delay", { text: FIRST_FRENCH.delay, status: "needs_review" });
      const saved = await readLocaleTranslations(w().project.projectId, FRENCH);
      expect(saved.delay).toMatchObject({ sourceOutdated: true });
      for (const key of ["confirm", "ticket", "refund"] as const) {
        expect(saved[key]).toMatchObject({ text: FIRST_FRENCH[key], status: "approved" });
      }
      expect(saved.seats).toMatchObject({ status: "rejected" });
    });

    // @journey edit.done > review.done
    step("9. the first freelancer fixes both strings, and the second goes over them", async () => {
      const { postEditor, proofreader, postEdit, proofread } = w();
      await openTaskStrings(postEditor, postEdit);
      await saveDraft(postEditor, STRINGS.seats.source, "seats", FIXED_SEATS);
      await saveDraft(postEditor, NEW_DELAY.source, "delay", POST_EDITED_DELAY);
      await finishTask(postEditor, postEdit);

      await openTaskStrings(proofreader, proofread);
      await approveTranslation(rowOf(proofreader, "seats"));
      await expectTranslation("seats", { text: FIXED_SEATS, status: "approved" });
      // Rewrites the other, and leaves its approval to the company.
      await saveDraft(proofreader, NEW_DELAY.source, "delay", PROOFREAD_DELAY);
      await finishTask(proofreader, proofread);
    });

    // @journey review.approve > after.download
    step(
      "10. the company's reviewer approves, and the approved file has the agency's text",
      async () => {
        const page = getE2ePage();
        const { project, reviewer } = w();
        await openContentEditor(reviewer.page, project, BOOKING, undefined, FRENCH);
        await approveTranslation(editorRow(reviewer.page, NEW_DELAY.source));
        await expectTranslation("delay", { text: PROOFREAD_DELAY, status: "approved" });

        await openFilesPage(page, project, BOOKING);
        const { content } = await downloadApprovedTranslations(page, BOOKING, FRENCH);
        expect(JSON.parse(content.toString("utf8"))).toEqual(FINAL_FRENCH);
      },
    );

    // @journey after.pay
    // @journey report.cost
    step(
      "11. Contributors shows each freelancer's words and cost, as worked out by hand",
      async () => {
        const { project, postEditor, proofreader, reviewer } = w();
        // The second day's approvals: the proofreader's of `seats`, the reviewer's of `delay`.
        await moveTodayTo(project.organizationId, { daysAgo: SECOND_DAY, approvals: 2 });
        await readSavesSince(project.organizationId, FIRST_DAY);
        await captureWork();
        await expectPaid(WHOLE_PROJECT_DAYS(), wholeProject());

        // A string a person fixes later counts once, on the day of the fix: the post-editor's
        // `seats` has moved to the second day.
        const firstDay = utcDay(FIRST_DAY);
        const first = stringsOf(["confirm", "ticket", "refund", "delay"]);
        await expectPaid({ from: firstDay, to: firstDay }, [
          {
            person: postEditor.displayName,
            finished: wordsOf(first),
            spentUsd: payFor(first, POST_EDIT_CARD),
          },
          {
            person: proofreader.displayName,
            finished: wordsOf(first),
            spentUsd: payFor(first, PROOFREAD_CARD),
          },
        ]);
        const secondDay = utcDay(SECOND_DAY);
        const second = [STRINGS.seats, NEW_DELAY];
        await expectPaid({ from: secondDay, to: secondDay }, [
          {
            person: postEditor.displayName,
            finished: wordsOf(second),
            spentUsd: payFor(second, POST_EDIT_CARD),
          },
          {
            person: proofreader.displayName,
            finished: wordsOf(second),
            spentUsd: payFor(second, PROOFREAD_CARD),
          },
          { person: reviewer.displayName, finished: NEW_DELAY.words, spentUsd: 0 },
        ]);
      },
    );

    // @journey people.agency.leaves
    step(
      "12. the agency leaves: its people lose access, their work and its cost stay",
      async () => {
        const page = getE2ePage();
        const { admin, project, lead, postEditor, proofreader } = w();
        const agency = [postEditor, proofreader, lead];
        const before = await readLocaleTranslations(project.projectId, FRENCH);
        await openMembersPage(page, admin);
        for (const { identity } of agency) {
          await removeMember(page, identity.email);
          await vi.waitFor(async () => {
            expect(await readMembership(project.organizationSlug, identity.email)).toBeUndefined();
          }, SAVED);
        }

        for (const person of agency) {
          await expectKeptOut(person.page, project.organizationSlug);
          for (const path of ["/jobs?relationship=assigned", "/reports/contributors"]) {
            await vi.waitFor(async () => {
              const { status } = await requestAs(person, "GET", path);
              expect(REFUSED_STATUSES, `${person.displayName} reads ${path}`).toContain(status);
            }, ACCESS_CHANGE);
          }
        }

        expect(await readLocaleTranslations(project.projectId, FRENCH)).toEqual(before);
        // Another run must not undo what was recorded for people who have left.
        await captureWork();
        await expectPaid(WHOLE_PROJECT_DAYS(), wholeProject());
      },
    );
  },
);
