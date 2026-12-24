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
 * HL-1720: filing QA findings as Linear issues. docker/linear-mock-e2e stands in for Linear, and
 * keeps the issues of each person's connection apart.
 */
import { randomUUID } from "node:crypto";

import type { Page } from "playwright";
import { describe, expect, it } from "vite-plus/test";

import { qaMessages } from "@/components/qa/qa.messages";
import { linearTeamMenuMessages } from "@/components/linear/linear-team-menu.messages";
import { qaSendToLinearMenuMessages } from "@/components/qa/qa-send-to-linear-menu.messages";
import { LINEAR_QA_FINDING_ISSUES_MAX } from "@/lib/linear/qa-finding-issues-limits";

import { e2eUrl, organizationPath } from "../constants";
import { openPage, useE2eBrowser } from "../fixtures/browser";
import { toast } from "../helpers/bilingual-files";
import { selectionResult } from "../helpers/done-mark";
import { signInMember } from "../helpers/content-editor-fixture";
import {
  provisionNativeProjectFixture,
  type NativeProjectFixture,
} from "../helpers/issue-sheet-fixture";
import { createTeam, setProjectTeam } from "../helpers/library-fixture";
import {
  connectLinear,
  expireLinearConnection,
  loadLinearTeams,
  readLinearIssues,
  setLinearMode,
  type LinearTeam,
} from "../helpers/linear-fixture";
import { requestAs } from "../helpers/person-task-fixture";
import { allowInSignInWindow, integrationRow, openIntegrations } from "../helpers/pipes-fixture";
import {
  changeTranslation,
  findingCheckbox,
  findingRow,
  openFinding,
  openProjectQa,
  PROBLEM_KEYS,
  provisionQaProject,
  readFinding,
  readRunFindings,
  runScan,
  seedScannedFinding,
  seedScannedFindings,
} from "../helpers/qa-findings-fixture";
import { uiPattern, uiText } from "../helpers/ui-text";

const messages = { ...linearTeamMenuMessages, ...qaSendToLinearMenuMessages };
const UI_TIMEOUT_MS = 30_000;
const TEST_TIMEOUT_MS = 300_000;
const CREATE_PATH = "/linear/qa-finding-issues";
const TEAMS_PATH = "/linear/teams";
const KEYS = ["cart.title", "home.title", "trial.title"] as const;

function linearTeam(key: string, name: string): LinearTeam {
  return { id: randomUUID(), key, name };
}

/** What Linear calls the issue of a finding that `seedScannedFindings` made. */
function issueTitle(key: string) {
  return `Spelling in fr-FR: ${key}`;
}

async function selectFindings(page: Page, keys: readonly string[]) {
  for (const key of keys) await findingCheckbox(page, key).click();
}

function sendButton(page: Page) {
  return page.getByRole("button", { name: uiText(messages.trigger), exact: true });
}

function teamItem(page: Page, team: LinearTeam) {
  return page.getByRole("menuitem", { name: team.name });
}

async function sendToTeam(page: Page, team: LinearTeam) {
  await sendButton(page).click({ timeout: UI_TIMEOUT_MS });
  await teamItem(page, team).click({ timeout: UI_TIMEOUT_MS });
}

/** Opens the QA page anew, selects a finding and expects the menu to say this instead of teams. */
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
    .getByRole("menuitem", { name: uiText(message), exact: true })
    .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
  await page.keyboard.press("Escape");
}

describe("Linear issues from QA findings", () => {
  useE2eBrowser();

  // @journey qa.linear
  it(
    "creates one issue for each selected finding, in the chosen team",
    async () => {
      const { page, admin, project } = await provisionQaProject();
      const other = linearTeam("OPS", "Operations");
      const chosen = linearTeam("LOC", "Localization");
      const linear = await connectLinear(page, admin, [other, chosen]);
      await runScan(page, project);

      await selectFindings(page, [PROBLEM_KEYS.numbers, PROBLEM_KEYS.spelling]);
      await sendToTeam(page, chosen);
      await selectionResult(
        page,
        uiPattern(messages.sent, { count: 2, destination: chosen.name }),
      ).waitFor({
        state: "visible",
        timeout: UI_TIMEOUT_MS,
      });

      const issues = await readLinearIssues(linear);
      // The title is go-svc's fixed English text. Linear's priorities: 2 is High, 3 is Medium.
      expect(issues.map(({ teamId, title, priority }) => ({ teamId, title, priority }))).toEqual([
        {
          teamId: chosen.id,
          title: `Numbers mismatch in fr-FR: ${PROBLEM_KEYS.numbers}`,
          priority: 2,
        },
        { teamId: chosen.id, title: `Spelling in fr-FR: ${PROBLEM_KEYS.spelling}`, priority: 3 },
      ]);
      const [numbers, spelling] = issues.map(({ description }) => description ?? "");
      expect(numbers).toContain("Your trial lasts 14 days");
      expect(numbers).toContain("Votre essai dure 15 jours");
      expect(spelling).toContain("Welcome to your workspace");
      expect(spelling).toContain("Bienvenue dans votre espacce");

      // Both are filed, so nothing is left to send a second time.
      await sendButton(page).waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });

      const link = /\]\((http[^)]+)\)/.exec(numbers!)?.[1];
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

  // @journey qa.linear.again
  it(
    "shows which findings have an issue, also after later scans, and never files one twice",
    async () => {
      const { page, admin, project, file } = await provisionQaProject();
      const key = PROBLEM_KEYS.spelling;
      const keyId = file.keyIds[key]!;
      const first = await readFinding((await runScan(page, project)).id, key);
      const reviewer = await signInMember(page, admin, "reviewer");
      const team = linearTeam("LOC", "Localization");
      const linear = await connectLinear(page, reviewer.identity, [team]);

      await openProjectQa(page, project);
      await selectFindings(page, [key]);
      await sendToTeam(page, team);
      const badge = findingRow(page, key).getByText(/^Linear LOC-\d+$/);
      await badge.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      const [issue] = await readLinearIssues(linear);
      const panel = await openFinding(page, key);
      expect(await panel.getByRole("link", { name: /^LOC-\d+$/ }).getAttribute("href")).toBe(
        issue!.url,
      );

      // A colleague, whose page was open since before, is told about that issue.
      const other = linearTeam("OPS", "Operations");
      const colleague = await signInMember(page, admin, "localization_manager");
      const colleagueLinear = await connectLinear(page, colleague.identity, [other]);
      const send = (findingId: string) =>
        requestAs(colleague, "POST", CREATE_PATH, { teamId: other.id, findingIds: [findingId] });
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
      expect(await readLinearIssues(colleagueLinear)).toEqual([]);

      // Fixed, then broken again: that is a new problem.
      await changeTranslation(keyId, "Bienvenue dans votre espace");
      expect(
        (await readRunFindings((await runScan(page, project)).id)).map((f) => f.key),
      ).not.toContain(key);
      await changeTranslation(keyId, "Bienvenue dans votre espacce");
      const back = await readFinding((await runScan(page, project)).id, key);
      expect(await badge.count()).toBe(0);
      expect(await send(back.id)).toMatchObject({ status: 201 });
      expect(await readLinearIssues(colleagueLinear)).toHaveLength(1);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey qa.linear.limit
  it(
    "refuses more findings than one action may file",
    async () => {
      const { page, admin, project } = await provisionQaProject();
      const team = linearTeam("LOC", "Localization");
      const linear = await connectLinear(page, admin, [team]);
      const keys = Array.from(
        { length: LINEAR_QA_FINDING_ISSUES_MAX + 1 },
        (_, index) => `title.${String(index).padStart(2, "0")}`,
      );
      const { findingIds } = await seedScannedFindings(project, keys);

      expect(
        await requestAs({ identity: admin }, "POST", CREATE_PATH, { teamId: team.id, findingIds }),
      ).toMatchObject({ status: 400, body: { error: "invalid_linear_issue_payload" } });

      await openProjectQa(page, project);
      await page
        .getByRole("checkbox", {
          name: uiText(qaMessages.selectAllOpen, { count: keys.length }),
          exact: true,
        })
        .click({ timeout: UI_TIMEOUT_MS });
      await sendButton(page).click();
      await page
        .getByRole("menuitem", {
          name: uiText(messages.tooMany, { max: LINEAR_QA_FINDING_ISSUES_MAX }),
          exact: true,
        })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      expect(await teamItem(page, team).count()).toBe(0);
      expect(await readLinearIssues(linear)).toEqual([]);

      // One fewer is allowed.
      await page.keyboard.press("Escape");
      await selectFindings(page, [keys[0]!]);
      await sendToTeam(page, team);
      await selectionResult(
        page,
        uiPattern(messages.sent, { count: LINEAR_QA_FINDING_ISSUES_MAX, destination: team.name }),
      ).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      expect((await readLinearIssues(linear)).map(({ title }) => title)).toEqual(
        keys.slice(1).map(issueTitle),
      );
    },
    TEST_TIMEOUT_MS,
  );

  // @journey qa.linear.failed
  it(
    "says so when Linear is not connected, access expired or Linear is down",
    async () => {
      const { page, admin, project } = await provisionQaProject();
      const { findingIds } = await seedScannedFindings(project, KEYS);
      const [key] = KEYS;
      const team = linearTeam("LOC", "Localization");
      const create = () =>
        requestAs({ identity: admin }, "POST", CREATE_PATH, { teamId: team.id, findingIds });

      await expectMenuSays(page, project, key, messages.notConnected);
      expect(await create()).toMatchObject({
        status: 400,
        body: { error: "linear_not_connected" },
      });

      const linear = await connectLinear(page, admin, [team]);
      for (const [mode, status, error, menuSays, toastSays] of [
        // Access was removed in Linear, which WorkOS does not know.
        [
          "expired",
          400,
          "linear_credentials_invalid",
          messages.notConnected,
          messages.notConnected,
        ],
        ["down", 503, "linear_request_failed", messages.loadError, messages.sendError],
      ] as const) {
        await setLinearMode(linear, mode);
        await expectMenuSays(page, project, key, menuSays);
        expect(await create()).toMatchObject({ status, body: { error } });

        // It breaks after the page has listed the teams.
        await setLinearMode(linear, "normal");
        await openProjectQa(page, project);
        await selectFindings(page, [key]);
        await sendButton(page).click();
        await teamItem(page, team).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
        await setLinearMode(linear, mode);
        await teamItem(page, team).click();
        await toast(page, uiPattern(toastSays)).waitFor({
          state: "visible",
          timeout: UI_TIMEOUT_MS,
        });
        expect(await page.locator('[data-sonner-toast][data-type="success"]').count()).toBe(0);
        // Still selected, to try again.
        expect(await findingCheckbox(page, key).isChecked()).toBe(true);
      }

      await setLinearMode(linear, "normal");
      await expireLinearConnection(admin);
      await expectMenuSays(page, project, key, messages.notConnected);
      expect(await create()).toMatchObject({
        status: 400,
        body: { error: "linear_pipes_needs_reauthorization" },
      });
      expect(await readLinearIssues(linear)).toEqual([]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey qa.linear.failed
  it(
    "keeps the findings Linear failed on selected, so that sending again files only those",
    async () => {
      const { page, admin, project } = await provisionQaProject();
      const team = linearTeam("LOC", "Localization");
      const linear = await connectLinear(page, admin, [team]);
      await seedScannedFindings(project, KEYS);
      const [failing, ...filed] = KEYS;

      await openProjectQa(page, project);
      await selectFindings(page, KEYS);
      await setLinearMode(linear, "normal", [failing]);
      await sendToTeam(page, team);
      await selectionResult(
        page,
        uiPattern(messages.partlySent, {
          count: filed.length,
          total: KEYS.length,
          destination: team.name,
        }),
      ).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      expect((await readLinearIssues(linear)).map(({ title }) => title)).toEqual(
        filed.map(issueTitle),
      );
      for (const key of KEYS) {
        expect(await findingCheckbox(page, key).isChecked(), key).toBe(key === failing);
      }

      await setLinearMode(linear, "normal");
      await sendToTeam(page, team);
      await selectionResult(
        page,
        uiPattern(messages.sent, { count: 1, destination: team.name }),
      ).waitFor({
        state: "visible",
        timeout: UI_TIMEOUT_MS,
      });
      expect((await readLinearIssues(linear)).map(({ title }) => title)).toEqual(
        KEYS.map(issueTitle),
      );
    },
    TEST_TIMEOUT_MS,
  );

  // @journey qa.linear.own
  it(
    "does not let a translator create issues",
    async () => {
      const { page, admin, project } = await provisionQaProject();
      const team = linearTeam("LOC", "Localization");
      const linear = await connectLinear(page, admin, [team]);
      const { findingIds } = await seedScannedFindings(project, KEYS);
      const translator = await signInMember(page, admin, "translator");

      await openProjectQa(page, project);
      await selectFindings(page, [KEYS[0]]);
      // The other actions on a selection are there.
      await page
        .getByRole("button", {
          name: uiText(qaMessages.ignoreSelected, { count: 1 }),
          exact: true,
        })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      expect(await sendButton(page).count()).toBe(0);

      const refused = { status: 403, body: { error: "forbidden" } };
      expect(await requestAs(translator, "GET", TEAMS_PATH)).toMatchObject(refused);
      expect(await requestAs(translator, "GET", "/pipes/linear/authorize-url")).toMatchObject(
        refused,
      );
      expect(
        await requestAs(translator, "POST", CREATE_PATH, { teamId: team.id, findingIds }),
      ).toMatchObject(refused);
      expect(await readLinearIssues(linear)).toEqual([]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey qa.linear.own
  it(
    "lets a reviewer connect their own Linear account from the menu, and no other provider",
    async () => {
      const { page, admin, project } = await provisionQaProject();
      await seedScannedFindings(project, KEYS);
      const reviewer = await signInMember(page, admin, "reviewer");
      const [key] = KEYS;

      // Opened once: the menu asks for the teams each time it opens without them, and `askedAgain`
      // must not catch that request.
      await openProjectQa(page, project);
      await selectFindings(page, [key]);
      await sendButton(page).click({ timeout: UI_TIMEOUT_MS });
      await page
        .getByRole("menuitem", { name: uiText(messages.notConnected), exact: true })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      // The page asks for the teams once the sign-in window has closed. Linear has none for this
      // new account until the test loads them, so the menu stays closed.
      const askedAgain = page.waitForResponse((response) => response.url().endsWith(TEAMS_PATH), {
        timeout: UI_TIMEOUT_MS,
      });
      await allowInSignInWindow(
        page,
        page.getByRole("menuitem", { name: uiText(messages.connect), exact: true }),
      );
      await askedAgain;
      const team = linearTeam("LOC", "Localization");
      const linear = await loadLinearTeams(reviewer.identity, [team]);

      // The finding is still selected.
      await sendToTeam(page, team);
      await selectionResult(
        page,
        uiPattern(messages.sent, { count: 1, destination: team.name }),
      ).waitFor({
        state: "visible",
        timeout: UI_TIMEOUT_MS,
      });
      expect((await readLinearIssues(linear)).map(({ title }) => title)).toEqual([issueTitle(key)]);

      await openIntegrations(page, reviewer.identity);
      await integrationRow(page, "linear").manage.waitFor({
        state: "visible",
        timeout: UI_TIMEOUT_MS,
      });
      const atlassian = integrationRow(page, "atlassian");
      await atlassian.row.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      expect(await atlassian.connect.count()).toBe(0);
      expect(await requestAs(reviewer, "GET", "/pipes/atlassian/authorize-url")).toMatchObject({
        status: 403,
        body: { error: "forbidden" },
      });

      expect((await requestAs(reviewer, "DELETE", "/pipes/linear")).status).toBe(204);
      expect(await requestAs(reviewer, "GET", TEAMS_PATH)).toMatchObject({
        status: 400,
        body: { error: "linear_not_connected" },
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey qa.linear.own
  it(
    "never uses one person's connection for another person",
    async () => {
      const { page, admin, project } = await provisionQaProject();
      const adminTeam = linearTeam("ADM", "Admin team");
      const adminLinear = await connectLinear(page, admin, [adminTeam]);
      const { findingIds } = await seedScannedFindings(project, KEYS);
      const manager = await signInMember(page, admin, "localization_manager");

      await expectMenuSays(page, project, KEYS[0], messages.notConnected);
      expect(
        await requestAs(manager, "POST", CREATE_PATH, { teamId: adminTeam.id, findingIds }),
      ).toMatchObject({ status: 400, body: { error: "linear_not_connected" } });

      const managerTeam = linearTeam("MGR", "Manager team");
      const managerLinear = await connectLinear(page, manager.identity, [managerTeam]);
      expect(managerLinear.token).not.toBe(adminLinear.token);
      await openProjectQa(page, project);
      await selectFindings(page, [KEYS[0]]);
      await sendButton(page).click();
      await teamItem(page, managerTeam).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      expect(await teamItem(page, adminTeam).count()).toBe(0);
      await teamItem(page, managerTeam).click();
      await selectionResult(
        page,
        uiPattern(messages.sent, { count: 1, destination: managerTeam.name }),
      ).waitFor({
        state: "visible",
        timeout: UI_TIMEOUT_MS,
      });
      expect((await readLinearIssues(managerLinear)).map(({ title }) => title)).toEqual([
        issueTitle(KEYS[0]),
      ]);
      expect(await readLinearIssues(adminLinear)).toEqual([]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey qa.linear.reconnect
  it(
    "connects Linear again from the menu after access was removed in Linear",
    async () => {
      const { page, admin, project } = await provisionQaProject();
      const team = linearTeam("LOC", "Localization");
      const before = await connectLinear(page, admin, [team]);
      await seedScannedFindings(project, KEYS);
      const [key] = KEYS;
      await setLinearMode(before, "expired");

      await openProjectQa(page, project);
      await selectFindings(page, [key]);
      await sendButton(page).click({ timeout: UI_TIMEOUT_MS });
      // The page asks for the teams once the sign-in window has closed.
      const askedAgain = page.waitForResponse((response) => response.url().endsWith(TEAMS_PATH), {
        timeout: UI_TIMEOUT_MS,
      });
      await allowInSignInWindow(
        page,
        page.getByRole("menuitem", { name: uiText(messages.connect), exact: true }),
      );
      await askedAgain;
      const after = await loadLinearTeams(admin, [team]);
      expect(after.token).not.toBe(before.token);

      // The finding is still selected.
      await sendToTeam(page, team);
      await selectionResult(
        page,
        uiPattern(messages.sent, { count: 1, destination: team.name }),
      ).waitFor({
        state: "visible",
        timeout: UI_TIMEOUT_MS,
      });
      expect((await readLinearIssues(after)).map(({ title }) => title)).toEqual([issueTitle(key)]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey qa.linear.team
  it(
    "says when there is no team, and offers the teams again when the chosen one is gone",
    async () => {
      const { page, admin, project } = await provisionQaProject();
      await seedScannedFindings(project, KEYS);
      const [key] = KEYS;
      await connectLinear(page, admin, []);
      await expectMenuSays(page, project, key, messages.noTeams);

      const removed = linearTeam("OLD", "Old team");
      const kept = linearTeam("LOC", "Localization");
      await loadLinearTeams(admin, [removed, kept]);
      await openProjectQa(page, project);
      await selectFindings(page, [key]);
      await sendButton(page).click({ timeout: UI_TIMEOUT_MS });
      await teamItem(page, removed).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      // Someone deletes the team in Linear while the menu is open.
      const linear = await loadLinearTeams(admin, [kept]);
      await teamItem(page, removed).click();
      await toast(page, uiPattern(messages.sendError)).waitFor({
        state: "visible",
        timeout: UI_TIMEOUT_MS,
      });
      expect(await readLinearIssues(linear)).toEqual([]);

      await sendToTeam(page, kept);
      await selectionResult(
        page,
        uiPattern(messages.sent, { count: 1, destination: kept.name }),
      ).waitFor({
        state: "visible",
        timeout: UI_TIMEOUT_MS,
      });
      expect(await teamItem(page, removed).count()).toBe(0);
      expect((await readLinearIssues(linear)).map(({ title }) => title)).toEqual([issueTitle(key)]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey qa.linear.workspace
  it(
    "files findings of several projects from the workspace's QA page, each linked to its project",
    async () => {
      const { page, admin, project } = await provisionQaProject();
      const other = await provisionNativeProjectFixture(admin, "Checkout E2E");
      await seedScannedFindings(project, ["home.title"]);
      await seedScannedFindings(other, ["cart.title"]);
      const team = linearTeam("LOC", "Localization");
      const linear = await connectLinear(page, admin, [team]);

      await openPage(page, organizationPath(project.organizationSlug, "/qa"), "page-qa");
      await selectFindings(page, ["home.title", "cart.title"]);
      await sendToTeam(page, team);
      const sent = selectionResult(
        page,
        uiPattern(messages.sent, { count: 2, destination: team.name }),
      );
      await sent.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });

      const issues = await readLinearIssues(linear);
      expect(issues.map(({ title }) => title)).toEqual(
        ["cart.title", "home.title"].map(issueTitle),
      );
      for (const [index, { projectId, projectName }] of [other, project].entries()) {
        const { description } = issues[index]!;
        expect(description).toContain(projectName);
        expect(description).toContain(
          e2eUrl(`/org/${project.organizationSlug}/projects/${projectId}/qa`),
        );
      }

      // The message opens the first new issue in Linear. The test only notes the address.
      await page.evaluate(() => {
        window.open = (url) => {
          document.documentElement.dataset.openedUrl = String(url);
          return null;
        };
      });
      await sent.getByRole("button", { name: /LOC-\d+/ }).click();
      const openedUrl = await page.evaluate(() => document.documentElement.dataset.openedUrl);
      expect(issues.map(({ url }) => url)).toContain(openedUrl);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey qa.linear.decided
  it(
    "files no issue for a finding someone ignored meanwhile, or in a project the person can't open",
    async () => {
      const { page, admin, project } = await provisionQaProject();
      const { findingIds } = await seedScannedFindings(project, KEYS);
      const hidden = await provisionNativeProjectFixture(admin, "Other team E2E");
      await setProjectTeam(
        hidden.projectId,
        await createTeam(project.organizationId, "Other team"),
      );
      const { findingId: hiddenFindingId } = await seedScannedFinding(hidden, "hidden.title");
      const [ignored, ...open] = KEYS;
      const reviewer = await signInMember(page, admin, "reviewer");
      const team = linearTeam("LOC", "Localization");
      const linear = await connectLinear(page, reviewer.identity, [team]);

      await openProjectQa(page, project);
      await selectFindings(page, KEYS);
      expect(
        await requestAs({ identity: admin }, "PATCH", `/qa-reports/findings/${findingIds[0]}`, {
          status: "ignored",
          reason: "A brand name",
        }),
      ).toMatchObject({ status: 200 });
      await sendToTeam(page, team);
      await selectionResult(
        page,
        uiPattern(messages.partlySent, {
          count: open.length,
          total: KEYS.length,
          destination: team.name,
        }),
      ).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      const titles = async () => (await readLinearIssues(linear)).map(({ title }) => title);
      expect(await titles()).toEqual(open.map(issueTitle));
      expect(await titles()).not.toContain(issueTitle(ignored));

      expect(
        await requestAs(reviewer, "POST", CREATE_PATH, {
          teamId: team.id,
          findingIds: [hiddenFindingId],
        }),
      ).toMatchObject({ status: 400, body: { error: "linear_findings_unavailable" } });
      expect(await titles()).toHaveLength(open.length);
    },
    TEST_TIMEOUT_MS,
  );
});
