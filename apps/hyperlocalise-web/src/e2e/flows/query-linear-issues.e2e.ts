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
 * Sending a query to Linear from its page. docker/linear-mock-e2e stands in for Linear. Sending
 * QA findings is in qa-linear-issues.e2e.ts, which also covers accounts that stop working.
 */
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { randomUUID } from "node:crypto";

import type { Page } from "playwright";
import { describe, expect, it } from "vite-plus/test";

import { issueLinearRowMessages as messages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/_components/issue-detail/issue-linear-row.messages";

import { e2eUrl } from "../constants";
import { useE2eBrowser } from "../fixtures/browser";
import { waitForDone } from "../helpers/done-mark";
import { toast } from "../helpers/bilingual-files";
import { signInMember } from "../helpers/content-editor-fixture";
import { connectLinear, readLinearIssues, type LinearTeam } from "../helpers/linear-fixture";
import { requestAs } from "../helpers/person-task-fixture";
import { seedScannedFinding } from "../helpers/qa-findings-fixture";
import { addQuery, openQuery, signInWithProject } from "../helpers/query-fixture";
import { uiPattern, uiText } from "../helpers/ui-text";

const UI_TIMEOUT_MS = 30_000;
const TEST_TIMEOUT_MS = 300_000;

function sendButton(page: Page) {
  return page.getByRole("button", { name: uiText(messages.trigger), exact: true });
}

function linearLink(page: Page) {
  return page.getByRole("link", { name: /^Linear LOC-\d+$/ });
}

describe("Linear issues from queries", () => {
  useE2eBrowser();

  // @journey query.work.linear
  it(
    "sends a query to Linear once, and shows its issue to everyone",
    async () => {
      const { page, admin, project } = await signInWithProject();
      const query = await addQuery(project, {
        title: "Is Pay a verb here?",
        description: "It is on the checkout button.",
        targetLocale: "fr-FR",
        priority: "P0",
      });
      const reviewer = await signInMember(page, admin.identity, "reviewer");

      await openQuery(page, project, query);
      await sendButton(page).click({ timeout: UI_TIMEOUT_MS });
      await page
        .getByRole("menuitem", { name: uiText(messages.notConnected), exact: true })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });

      const team: LinearTeam = { id: randomUUID(), key: "LOC", name: "Localization" };
      const linear = await connectLinear(page, reviewer.identity, [team]);
      await openQuery(page, project, query);
      await sendButton(page).click({ timeout: UI_TIMEOUT_MS });
      await page.getByRole("menuitem", { name: team.name }).click({ timeout: UI_TIMEOUT_MS });
      await linearLink(page).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      expect(await sendButton(page).count()).toBe(0);

      const [issue, ...others] = await readLinearIssues(linear);
      expect(others).toEqual([]);
      // Linear's priorities: 1 is Urgent.
      expect(issue).toMatchObject({ teamId: team.id, title: query.title, priority: 1 });
      expect(issue!.description).toContain("It is on the checkout button.");
      expect(issue!.description).toContain("fr-FR");
      expect(await linearLink(page).getAttribute("href")).toBe(issue!.url);
      await waitForDone(page, doneMarkMessages.created);

      // The issue leads back to the query.
      const link = /\]\((http[^)]+)\)/.exec(issue!.description ?? "")?.[1];
      expect(link).toContain(
        e2eUrl(`/org/${project.organizationSlug}/projects/${project.projectId}/issue-sheet/`),
      );
      await page.goto(link!, { waitUntil: "domcontentloaded" });
      await linearLink(page).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });

      // Someone whose page was open since before gets the same issue.
      expect(
        await requestAs(reviewer, "POST", "/linear/query-issues", {
          teamId: team.id,
          projectId: project.projectId,
          queryId: query.id,
        }),
      ).toMatchObject({ status: 200, body: { alreadySent: true, issue: { url: issue!.url } } });
      expect(await readLinearIssues(linear)).toHaveLength(1);

      // A translator sees the issue, and cannot make one.
      const second = await addQuery(project, { title: "Which tone?" });
      const translator = await signInMember(page, admin.identity, "translator");
      await openQuery(page, project, query);
      await linearLink(page).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      await openQuery(page, project, second);
      expect(await sendButton(page).count()).toBe(0);
      expect(
        await requestAs(translator, "POST", "/linear/query-issues", {
          teamId: team.id,
          projectId: project.projectId,
          queryId: second.id,
        }),
      ).toMatchObject({ status: 403, body: { error: "forbidden" } });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey query.work.linear
  it(
    "shares one issue between a QA finding and the query made from it",
    async () => {
      const { page, admin, project } = await signInWithProject();
      const { findingId } = await seedScannedFinding(project, "home.title");
      const team: LinearTeam = { id: randomUUID(), key: "LOC", name: "Localization" };
      const linear = await connectLinear(page, admin.identity, [team]);
      const promoted = await requestAs(admin, "POST", "/qa-reports/findings/promote", {
        findingIds: [findingId],
      });
      const [{ issueId }] = (promoted.body as { results: { issueId: string }[] }).results;
      const query = { id: issueId, title: "" };

      await openQuery(page, project, query);
      await sendButton(page).click({ timeout: UI_TIMEOUT_MS });
      await page.getByRole("menuitem", { name: team.name }).click({ timeout: UI_TIMEOUT_MS });
      await linearLink(page).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      const [issue] = await readLinearIssues(linear);

      expect(
        await requestAs(admin, "POST", "/linear/qa-finding-issues", {
          teamId: team.id,
          findingIds: [findingId],
        }),
      ).toMatchObject({ status: 200, body: { alreadySent: [{ findingId, url: issue!.url }] } });
      expect(await readLinearIssues(linear)).toHaveLength(1);
    },
    TEST_TIMEOUT_MS,
  );
});
