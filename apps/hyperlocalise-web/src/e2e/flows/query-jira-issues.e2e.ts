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
 * Sending a query to Jira from its page. docker/jira-mock-e2e stands in for Jira. Sending QA
 * findings is in qa-jira-issues.e2e.ts, which also covers accounts that stop working.
 */
import type { Page } from "playwright";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { describe, expect, it } from "vite-plus/test";

import { issueJiraRowMessages as messages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/_components/issue-detail/issue-jira-row.messages";

import { e2eUrl } from "../constants";
import { useE2eBrowser } from "../fixtures/browser";
import { waitForDone } from "../helpers/done-mark";
import { toast } from "../helpers/bilingual-files";
import { signInMember } from "../helpers/content-editor-fixture";
import {
  connectJira,
  issueLink,
  jiraSite,
  pickJiraProject,
  readJiraIssues,
  type JiraProject,
} from "../helpers/jira-fixture";
import { requestAs } from "../helpers/person-task-fixture";
import { seedScannedFinding } from "../helpers/qa-findings-fixture";
import { addQuery, openQuery, signInWithProject } from "../helpers/query-fixture";
import { uiPattern, uiText } from "../helpers/ui-text";

const UI_TIMEOUT_MS = 30_000;
const TEST_TIMEOUT_MS = 300_000;
const LOCALIZATION: JiraProject = { id: "10001", key: "LOC", name: "Localization" };

function sendButton(page: Page) {
  return page.getByRole("button", { name: uiText(messages.trigger), exact: true });
}

function jiraLink(page: Page) {
  return page.getByRole("link", { name: "Jira LOC-1", exact: true });
}

describe("Jira issues from queries", () => {
  useE2eBrowser();

  // @journey query.work.jira
  it(
    "sends a query to Jira once, and shows its issue to everyone",
    async () => {
      const { page, admin, project } = await signInWithProject();
      const query = await addQuery(project, {
        title: "Is Pay a verb here?",
        description: "It is on the checkout button.\nWe need it for Friday.",
        targetLocale: "fr-FR",
        priority: "P0",
      });
      const reviewer = await signInMember(page, admin.identity, "reviewer");

      await openQuery(page, project, query);
      await sendButton(page).click({ timeout: UI_TIMEOUT_MS });
      await page
        .getByText(uiText(messages.notConnected), { exact: true })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });

      const site = jiraSite("harbour", [LOCALIZATION]);
      const jira = await connectJira(page, reviewer.identity, [site]);
      await openQuery(page, project, query);
      await sendButton(page).click({ timeout: UI_TIMEOUT_MS });
      await pickJiraProject(page, LOCALIZATION);
      await jiraLink(page).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      expect(await sendButton(page).count()).toBe(0);
      await waitForDone(page, doneMarkMessages.created);

      const [issue, ...others] = await readJiraIssues(jira);
      expect(others).toEqual([]);
      expect(issue).toMatchObject({
        projectId: LOCALIZATION.id,
        summary: query.title,
        priority: "Highest",
      });
      const description = JSON.stringify(issue!.description);
      expect(description).toContain("It is on the checkout button.");
      expect(description).toContain("We need it for Friday.");
      expect(description).toContain("fr-FR");
      expect(await jiraLink(page).getAttribute("href")).toBe(issue!.url);

      // The issue leads back to the query.
      const link = issueLink(issue!);
      expect(link).toContain(
        e2eUrl(`/org/${project.organizationSlug}/projects/${project.projectId}/issue-sheet/`),
      );
      await page.goto(link!, { waitUntil: "domcontentloaded" });
      await jiraLink(page).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });

      // Someone whose page was open since before gets the same issue.
      const send = (as: typeof reviewer, queryId: string) =>
        requestAs(as, "POST", "/jira/query-issues", {
          siteId: site.id,
          jiraProjectId: LOCALIZATION.id,
          projectId: project.projectId,
          queryId,
        });
      expect(await send(reviewer, query.id)).toMatchObject({
        status: 200,
        body: { alreadySent: true, issue: { url: issue!.url } },
      });
      expect(await readJiraIssues(jira)).toHaveLength(1);

      // A translator sees the issue, and cannot make one.
      const second = await addQuery(project, { title: "Which tone?" });
      const translator = await signInMember(page, admin.identity, "translator");
      await openQuery(page, project, query);
      await jiraLink(page).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      await openQuery(page, project, second);
      expect(await sendButton(page).count()).toBe(0);
      expect(await send(translator, second.id)).toMatchObject({
        status: 403,
        body: { error: "forbidden" },
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey query.work.jira
  it(
    "shares one issue between a QA finding and the query made from it",
    async () => {
      const { page, admin, project } = await signInWithProject();
      const { findingId } = await seedScannedFinding(project, "home.title");
      const site = jiraSite("harbour", [LOCALIZATION]);
      const jira = await connectJira(page, admin.identity, [site]);
      const promoted = await requestAs(admin, "POST", "/qa-reports/findings/promote", {
        findingIds: [findingId],
      });
      const [{ issueId }] = (promoted.body as { results: { issueId: string }[] }).results;

      await openQuery(page, project, { id: issueId, title: "" });
      await sendButton(page).click({ timeout: UI_TIMEOUT_MS });
      await pickJiraProject(page, LOCALIZATION);
      await jiraLink(page).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      const [issue] = await readJiraIssues(jira);

      expect(
        await requestAs(admin, "POST", "/jira/qa-finding-issues", {
          siteId: site.id,
          jiraProjectId: LOCALIZATION.id,
          findingIds: [findingId],
        }),
      ).toMatchObject({ status: 200, body: { alreadySent: [{ findingId, url: issue!.url }] } });
      expect(await readJiraIssues(jira)).toHaveLength(1);
    },
    TEST_TIMEOUT_MS,
  );
});
