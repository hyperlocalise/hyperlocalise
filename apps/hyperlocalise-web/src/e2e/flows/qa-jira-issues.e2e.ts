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
 * Filing QA findings as Jira issues. docker/jira-mock-e2e stands in for Jira, and keeps the issues
 * of each person's connection apart. What it shares with Linear, such as findings of several
 * projects or too many at once, is in qa-linear-issues.e2e.ts.
 */
import type { Page } from "playwright";
import { describe, expect, it } from "vite-plus/test";

import { jiraProjectMenuMessages } from "@/components/jira/jira-project-menu.messages";
import { qaMessages } from "@/packages/qa/reviewing-findings/qa.messages";
import { qaSendToJiraMenuMessages } from "@/components/qa/qa-send-to-jira-menu.messages";

import { e2eUrl } from "../constants";
import { useE2eBrowser } from "../fixtures/browser";
import { toast } from "../helpers/bilingual-files";
import { selectionResult } from "../helpers/done-mark";
import { signInMember } from "../helpers/content-editor-fixture";
import type { NativeProjectFixture } from "../helpers/issue-sheet-fixture";
import {
  connectJira,
  issueLink,
  jiraSite,
  loadJiraSites,
  pickJiraProject,
  projectOption,
  readJiraIssues,
  setJiraMode,
  type JiraProject,
} from "../helpers/jira-fixture";
import { requestAs } from "../helpers/person-task-fixture";
import { allowInSignInWindow, integrationRow, openIntegrations } from "../helpers/pipes-fixture";
import {
  findingCheckbox,
  findingRow,
  openFinding,
  openProjectQa,
  PROBLEM_KEYS,
  provisionQaProject,
  readFinding,
  runScan,
  seedScannedFindings,
} from "../helpers/qa-findings-fixture";
import { uiPattern, uiText } from "../helpers/ui-text";
import { expectFailure } from "../helpers/failure-notice";

const messages = { ...jiraProjectMenuMessages, ...qaSendToJiraMenuMessages };
const UI_TIMEOUT_MS = 30_000;
const TEST_TIMEOUT_MS = 300_000;
const CREATE_PATH = "/jira/qa-finding-issues";
const PROJECTS_PATH = "/jira/projects";
const KEYS = ["cart.title", "home.title", "trial.title"] as const;
const LOCALIZATION: JiraProject = { id: "10001", key: "LOC", name: "Localization" };
const OPERATIONS: JiraProject = { id: "10002", key: "OPS", name: "Operations" };

/** What Jira calls the issue of a finding that `seedScannedFindings` made. */
function issueSummary(key: string) {
  return `Spelling in fr-FR: ${key}`;
}

async function selectFindings(page: Page, keys: readonly string[]) {
  for (const key of keys) await findingCheckbox(page, key).click();
}

function sendButton(page: Page) {
  return page.getByRole("button", { name: uiText(messages.trigger), exact: true });
}

async function sendToProject(page: Page, project: JiraProject) {
  await sendButton(page).click({ timeout: UI_TIMEOUT_MS });
  await pickJiraProject(page, project);
}

async function expectResult(page: Page, text: RegExp) {
  await selectionResult(page, text).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
}

async function expectToast(page: Page, text: RegExp) {
  await toast(page, text).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
}

/** Opens the QA page anew, selects a finding and expects the menu to say this instead of projects. */
async function expectMenuSays(
  page: Page,
  project: NativeProjectFixture,
  key: string,
  message: (typeof messages)[keyof typeof messages],
) {
  await openProjectQa(page, project);
  await selectFindings(page, [key]);
  await sendButton(page).click({ timeout: UI_TIMEOUT_MS });
  await page
    .getByText(uiText(message), { exact: true })
    .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
  await page.keyboard.press("Escape");
}

describe("Jira issues from QA findings", () => {
  useE2eBrowser();

  // @journey qa.jira
  it(
    "creates one issue for each selected finding, in the chosen project of the chosen site",
    async () => {
      const { page, admin, project } = await provisionQaProject();
      // Ids are only unique within a site.
      const other = jiraSite("harbour-labs", [{ ...OPERATIONS, id: LOCALIZATION.id }]);
      const chosen = jiraSite("harbour", [
        OPERATIONS,
        LOCALIZATION,
        { id: "10003", key: "SEC", name: "Secret project", canCreate: false },
      ]);
      const jira = await connectJira(page, admin, [other, chosen]);
      await runScan(page, project);

      await selectFindings(page, [PROBLEM_KEYS.numbers, PROBLEM_KEYS.spelling]);
      await sendButton(page).click({ timeout: UI_TIMEOUT_MS });
      await projectOption(page, LOCALIZATION).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      // Two sites have a project named Operations, so the list names the sites.
      expect((await projectOption(page, OPERATIONS).allInnerTexts()).join(" ")).toContain(
        other.name,
      );
      expect(await page.getByRole("option").count()).toBe(3);
      await pickJiraProject(page, LOCALIZATION);
      await expectResult(
        page,
        uiPattern(messages.sent, { count: 2, destination: LOCALIZATION.name }),
      );

      const issues = await readJiraIssues(jira);
      // The summary is go-svc's fixed English text.
      expect(
        issues.map(({ siteId, projectId, summary, issueType, priority }) => ({
          siteId,
          projectId,
          summary,
          issueType,
          priority,
        })),
      ).toEqual([
        {
          siteId: chosen.id,
          projectId: LOCALIZATION.id,
          summary: `Numbers mismatch in fr-FR: ${PROBLEM_KEYS.numbers}`,
          issueType: "Task",
          priority: "High",
        },
        {
          siteId: chosen.id,
          projectId: LOCALIZATION.id,
          summary: `Spelling in fr-FR: ${PROBLEM_KEYS.spelling}`,
          issueType: "Task",
          priority: "Medium",
        },
      ]);
      const [numbers, spelling] = issues.map(({ description }) => JSON.stringify(description));
      expect(numbers).toContain("Your trial lasts 14 days");
      expect(numbers).toContain("Votre essai dure 15 jours");
      expect(spelling).toContain("Welcome to your workspace");
      expect(spelling).toContain("Bienvenue dans votre espacce");

      const link = issueLink(issues[0]!);
      // Without a language, so that it opens in the reader's own.
      expect(link).toBe(
        e2eUrl(`/org/${project.organizationSlug}/projects/${project.projectId}/qa`),
      );
      await page.goto(link!, { waitUntil: "domcontentloaded" });
      await page
        .getByTestId("page-project-qa")
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey qa.jira.again
  it(
    "shows which findings have an issue, also after the next scan, and never files one twice",
    async () => {
      const { page, admin, project } = await provisionQaProject();
      const key = PROBLEM_KEYS.spelling;
      const first = await readFinding((await runScan(page, project)).id, key);
      const reviewer = await signInMember(page, admin, "reviewer");
      const jira = await connectJira(page, reviewer.identity, [
        jiraSite("harbour", [LOCALIZATION]),
      ]);

      await openProjectQa(page, project);
      await selectFindings(page, [key]);
      await sendToProject(page, LOCALIZATION);
      const badge = findingRow(page, key).getByText("Jira LOC-1", { exact: true });
      await badge.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      const [issue] = await readJiraIssues(jira);
      const panel = await openFinding(page, key);
      expect(
        await panel.getByRole("link", { name: "LOC-1", exact: true }).getAttribute("href"),
      ).toBe(issue!.url);

      // A colleague, whose page was open since before, is told about that issue.
      const colleague = await signInMember(page, admin, "localization_manager");
      const site = jiraSite("harbour-labs", [OPERATIONS]);
      const colleagueJira = await connectJira(page, colleague.identity, [site]);
      const send = (findingId: string) =>
        requestAs(colleague, "POST", CREATE_PATH, {
          siteId: site.id,
          jiraProjectId: OPERATIONS.id,
          findingIds: [findingId],
        });
      const alreadySent = (findingId: string) => ({
        status: 200,
        body: { issues: [], alreadySent: [{ findingId, url: issue!.url }] },
      });
      expect(await send(first.id)).toMatchObject(alreadySent(first.id));

      // The next scan writes new findings. The same problem still has its issue.
      const second = await readFinding((await runScan(page, project)).id, key);
      expect(second.id).not.toBe(first.id);
      await badge.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      await selectFindings(page, [key]);
      await page
        .getByRole("button", { name: uiText(qaMessages.ignoreSelected, { count: 1 }), exact: true })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      expect(await sendButton(page).count()).toBe(0);
      expect(await send(second.id)).toMatchObject(alreadySent(second.id));
      expect(await readJiraIssues(colleagueJira)).toEqual([]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey qa.jira.failed
  it(
    "says so when Jira is not connected, access expired or Jira is down",
    async () => {
      const { page, admin, project } = await provisionQaProject();
      const { findingIds } = await seedScannedFindings(project, KEYS);
      const [key] = KEYS;
      const site = jiraSite("harbour", [LOCALIZATION]);
      const create = () =>
        requestAs({ identity: admin }, "POST", CREATE_PATH, {
          siteId: site.id,
          jiraProjectId: LOCALIZATION.id,
          findingIds,
        });

      await expectMenuSays(page, project, key, messages.notConnected);
      expect(await create()).toMatchObject({ status: 400, body: { error: "jira_not_connected" } });

      const jira = await connectJira(page, admin, [site]);
      for (const [mode, status, error, menuSays, toastSays] of [
        // Access was removed in Atlassian, which WorkOS does not know.
        ["expired", 400, "jira_credentials_invalid", messages.notConnected, messages.notConnected],
        ["down", 503, "jira_request_failed", messages.loadError, messages.sendError],
      ] as const) {
        await setJiraMode(jira, mode);
        await expectMenuSays(page, project, key, menuSays);
        expect(await create()).toMatchObject({ status, body: { error } });

        // It breaks after the page has listed the projects.
        await setJiraMode(jira, "normal");
        await openProjectQa(page, project);
        await selectFindings(page, [key]);
        await sendButton(page).click();
        await projectOption(page, LOCALIZATION).waitFor({
          state: "visible",
          timeout: UI_TIMEOUT_MS,
        });
        await setJiraMode(jira, mode);
        await projectOption(page, LOCALIZATION).click();
        await expectFailure(page, uiPattern(toastSays));
        // Still selected, to try again.
        expect(await findingCheckbox(page, key).isChecked()).toBe(true);
      }
      expect(await readJiraIssues(jira)).toEqual([]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey qa.jira.failed
  it(
    "keeps the findings Jira failed on selected, so that sending again files only those",
    async () => {
      const { page, admin, project } = await provisionQaProject();
      const jira = await connectJira(page, admin, [jiraSite("harbour", [LOCALIZATION])]);
      await seedScannedFindings(project, KEYS);
      const [failing, ...filed] = KEYS;
      const summaries = async () => (await readJiraIssues(jira)).map(({ summary }) => summary);

      await openProjectQa(page, project);
      await selectFindings(page, KEYS);
      await setJiraMode(jira, "normal", [failing]);
      await sendToProject(page, LOCALIZATION);
      await expectResult(
        page,
        uiPattern(messages.partlySent, {
          count: filed.length,
          total: KEYS.length,
          destination: LOCALIZATION.name,
        }),
      );
      expect(await summaries()).toEqual(filed.map(issueSummary));
      for (const key of KEYS) {
        expect(await findingCheckbox(page, key).isChecked(), key).toBe(key === failing);
      }

      await setJiraMode(jira, "normal");
      await sendToProject(page, LOCALIZATION);
      await expectResult(
        page,
        uiPattern(messages.sent, { count: 1, destination: LOCALIZATION.name }),
      );
      expect(await summaries()).toEqual(KEYS.map(issueSummary));
    },
    TEST_TIMEOUT_MS,
  );

  // @journey qa.jira.project
  it(
    "says when no project can be used, the chosen one is gone, or it requires other fields",
    async () => {
      const { page, admin, project } = await provisionQaProject();
      await seedScannedFindings(project, KEYS);
      const [key] = KEYS;
      await connectJira(page, admin, [
        jiraSite("harbour", [{ ...LOCALIZATION, canCreate: false }]),
      ]);
      await expectMenuSays(page, project, key, messages.noProjects);

      const strict = { id: "10004", key: "FIN", name: "Finance", requiredFields: ["Cost center"] };
      await loadJiraSites(admin, [jiraSite("harbour", [OPERATIONS, strict, LOCALIZATION])]);
      await openProjectQa(page, project);
      await selectFindings(page, [key]);
      await sendToProject(page, strict);
      await expectFailure(page, uiPattern(messages.requiredFields, { fields: "Cost center" }));

      await sendButton(page).click();
      await projectOption(page, OPERATIONS).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      // Someone takes the project away while the list is open.
      const site = jiraSite("harbour", [LOCALIZATION]);
      const jira = await loadJiraSites(admin, [site]);
      await projectOption(page, OPERATIONS).click();
      await expectFailure(page, uiPattern(messages.projectUnavailable));
      expect(await readJiraIssues(jira)).toEqual([]);

      await sendToProject(page, LOCALIZATION);
      await expectResult(
        page,
        uiPattern(messages.sent, { count: 1, destination: LOCALIZATION.name }),
      );
      expect((await readJiraIssues(jira)).map(({ summary }) => summary)).toEqual([
        issueSummary(key),
      ]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey qa.jira.own
  it(
    "lets a reviewer connect their own Jira account from the menu, and gives a translator none",
    async () => {
      const { page, admin, project } = await provisionQaProject();
      const { findingIds } = await seedScannedFindings(project, KEYS);
      const site = jiraSite("harbour", [LOCALIZATION]);
      const adminJira = await connectJira(page, admin, [site]);
      const body = { siteId: site.id, jiraProjectId: LOCALIZATION.id, findingIds };
      const [key] = KEYS;

      const translator = await signInMember(page, admin, "translator");
      await openProjectQa(page, project);
      await selectFindings(page, [key]);
      await page
        .getByRole("button", { name: uiText(qaMessages.ignoreSelected, { count: 1 }), exact: true })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      expect(await sendButton(page).count()).toBe(0);
      const refused = { status: 403, body: { error: "forbidden" } };
      expect(await requestAs(translator, "GET", PROJECTS_PATH)).toMatchObject(refused);
      expect(await requestAs(translator, "GET", "/pipes/jira/authorize-url")).toMatchObject(
        refused,
      );
      expect(await requestAs(translator, "POST", CREATE_PATH, body)).toMatchObject(refused);

      const reviewer = await signInMember(page, admin, "reviewer");
      // The admin's connection is not the reviewer's.
      expect(await requestAs(reviewer, "POST", CREATE_PATH, body)).toMatchObject({
        status: 400,
        body: { error: "jira_not_connected" },
      });
      await openProjectQa(page, project);
      await selectFindings(page, [key]);
      await sendButton(page).click({ timeout: UI_TIMEOUT_MS });
      const connect = page.getByRole("button", { name: uiText(messages.connect), exact: true });
      await connect.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      // The page asks for the projects once the sign-in window has closed. Jira does not know this
      // new account until the test loads it, so the list says to connect.
      const askedAgain = page.waitForResponse(
        (response) => response.url().endsWith(PROJECTS_PATH),
        { timeout: UI_TIMEOUT_MS },
      );
      await allowInSignInWindow(page, connect);
      await askedAgain;
      const jira = await loadJiraSites(reviewer.identity, [site]);

      // The finding is still selected.
      await page.keyboard.press("Escape");
      await sendToProject(page, LOCALIZATION);
      await expectResult(
        page,
        uiPattern(messages.sent, { count: 1, destination: LOCALIZATION.name }),
      );
      expect((await readJiraIssues(jira)).map(({ summary }) => summary)).toEqual([
        issueSummary(key),
      ]);
      expect(await readJiraIssues(adminJira)).toEqual([]);

      await openIntegrations(page, reviewer.identity);
      await integrationRow(page, "jira").manage.waitFor({
        state: "visible",
        timeout: UI_TIMEOUT_MS,
      });
      expect((await requestAs(reviewer, "DELETE", "/pipes/jira")).status).toBe(204);
      expect(await requestAs(reviewer, "GET", PROJECTS_PATH)).toMatchObject({
        status: 400,
        body: { error: "jira_not_connected" },
      });
    },
    TEST_TIMEOUT_MS,
  );
});
