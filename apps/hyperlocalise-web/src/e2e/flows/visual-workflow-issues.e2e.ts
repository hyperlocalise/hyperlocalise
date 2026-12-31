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
 * The ready-made workflow step that creates a Linear or Jira issue: set up on the canvas, and run.
 * linear-tickets-automatic.e2e.ts has the issue a workflow files with a plain HTTP step.
 */
import { randomUUID } from "node:crypto";

import { describe, expect, it } from "vite-plus/test";

import { addingStepsMessages } from "@/packages/workflows/adding-steps/adding-steps.messages";
import { changingStepSettingsMessages as messages } from "@/packages/workflows/changing-step-settings/changing-step-settings.messages";
import { settingUpStepsMessages } from "@/packages/workflows/setting-up-steps/setting-up-steps.messages";
import { stepIssueDestinationFieldMessages as destinationMessages } from "@/packages/workflows/setting-up-steps/step-issue-destination-field.messages";

import { useE2eBrowser } from "../fixtures/browser";
import { connectJira, jiraSite, readJiraIssues, setJiraMode } from "../helpers/jira-fixture";
import { loadLinearTeams, readLinearIssues, type LinearTeam } from "../helpers/linear-fixture";
import { allowInSignInWindow } from "../helpers/pipes-fixture";
import { uiText } from "../helpers/ui-text";
import {
  openWorkflowEditor,
  patchWorkflow,
  readStepRuns,
  readWebhookUrl,
  readWorkflow,
  recordStep,
  requestPublish,
  seedWorkflow,
  sendWebhook,
  waitForWorkflowRuns,
  workflowDefinition,
  type WorkflowNode,
} from "../helpers/visual-workflow-fixture";
import {
  addStep,
  chooseSetting,
  fillSetting,
  saveWorkflow,
  selectStep,
  stepPanel,
} from "../helpers/workflow-editor";
import { provisionWorkflowWorkspace } from "../helpers/workflow-run-fixture";

const TEST_TIMEOUT_MS = 300_000;
const UI_TIMEOUT_MS = 30_000;
const TEAMS_PATH = "/linear/teams";
const WEBHOOK: WorkflowNode = { id: "trigger", type: "trigger.webhook" };

describe("a workflow step that creates an issue", () => {
  useE2eBrowser();

  // @journey flow.issue.linear
  it(
    "is set up on the canvas with a connected Linear account and creates an issue in the team picked",
    async () => {
      const { page, owner, project } = await provisionWorkflowWorkspace("Linear step E2E");
      const teams: LinearTeam[] = [
        { id: randomUUID(), key: "LOC", name: "Localization" },
        { id: randomUUID(), key: "WEB", name: "Website" },
      ];
      const id = await seedWorkflow(
        project,
        workflowDefinition("Report late files", [WEBHOOK], []),
      );
      await openWorkflowEditor(page, project.organizationSlug, id);
      await addStep(page, addingStepsMessages.nodeCreateIssue, "trigger");
      await chooseSetting(
        page,
        settingUpStepsMessages.issueTracker,
        uiText(messages.issueTrackerLinear),
      );

      const connect = stepPanel(page).getByRole("button", {
        name: uiText(destinationMessages.linearConnect),
        exact: true,
      });
      await connect.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      // The step asks for the teams once the sign-in window has closed. Linear does not know this new
      // account until the test loads it, so the step still says to connect.
      const askedAgain = page.waitForResponse((response) => response.url().endsWith(TEAMS_PATH), {
        timeout: UI_TIMEOUT_MS,
      });
      await allowInSignInWindow(page, connect);
      await askedAgain;
      const linear = await loadLinearTeams(owner, teams);
      await selectStep(page, "trigger");
      await selectStep(page, "create_issue");

      await stepPanel(page)
        .getByRole("combobox", { name: uiText(destinationMessages.linearLabel), exact: true })
        .click({ timeout: UI_TIMEOUT_MS });
      await page.getByRole("option").filter({ hasText: "Website" }).click();
      await fillSetting(page, settingUpStepsMessages.issueTitle, "{{ trigger.body.file }} is late");
      await fillSetting(
        page,
        settingUpStepsMessages.issueDescription,
        "Due {{ trigger.body.due }}. See {{ trigger.body.link }}",
        { optional: true },
      );
      await chooseSetting(
        page,
        settingUpStepsMessages.issuePriority,
        uiText(messages.issuePriorityHigh),
      );
      await saveWorkflow(page);
      await expect
        .poll(async () => JSON.stringify((await readWorkflow(id)).definition), {
          timeout: UI_TIMEOUT_MS,
        })
        .toContain(teams[1]!.id);
      const published = await requestPublish(page, project, id);
      expect(published.status, JSON.stringify(published.body)).toBe(200);

      const url = await readWebhookUrl(page, project, id);
      const body = { file: "checkout.json", due: "Friday", link: "https://example.com/jobs/1" };
      expect(await sendWebhook(url, JSON.stringify(body))).toMatchObject({ status: 202 });
      const run = await waitForWorkflowRuns(id, 1);
      const steps = await readStepRuns(run.id);
      expect(run, JSON.stringify(steps)).toMatchObject({ status: "succeeded" });
      const [issue] = await readLinearIssues(linear);
      expect(issue).toMatchObject({
        teamId: teams[1]!.id,
        title: "checkout.json is late",
        description: "Due Friday. See https://example.com/jobs/1",
        priority: 2,
      });
      expect(steps.create_issue).toMatchObject([
        { output: { identifier: issue!.identifier, url: issue!.url } },
      ]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey flow.issue.jira > flow.error
  it(
    "creates a Jira issue once, and takes the error path when access to Jira has ended",
    async () => {
      const { page, owner, project } = await provisionWorkflowWorkspace("Jira step E2E");
      const site = jiraSite("acme", [
        { id: "10001", key: "LOC", name: "Localization" },
        { id: "10002", key: "WEB", name: "Website" },
      ]);
      const jira = await connectJira(page, owner, [site]);
      const definition = workflowDefinition(
        "File in Jira",
        [
          WEBHOOK,
          {
            id: "issue",
            type: "action.create_issue",
            config: {
              tracker: "jira",
              destination: "LOC",
              title: "{{ trigger.body.file }} is late",
              description: "See {{ trigger.body.link }}",
              priority: "medium",
              onError: "branch",
            },
          },
          recordStep("filed", {
            key: "{{ nodes.issue.identifier }}",
            url: "{{ nodes.issue.url }}",
          }),
          recordStep("refused", { reason: "{{ nodes.issue.error.message }}" }),
        ],
        [
          ["trigger", "issue"],
          ["issue", "filed"],
          ["issue", "refused", "error"],
        ],
      );
      const id = await seedWorkflow(project, definition);
      // Saving gives the step the account of the person who saves.
      await patchWorkflow(page, project, id, { definition });
      const published = await requestPublish(page, project, id);
      expect(published.status, JSON.stringify(published.body)).toBe(200);
      const url = await readWebhookUrl(page, project, id);
      const start = async (count: number) => {
        const body = { file: "checkout.json", link: "https://example.com/jobs/1" };
        expect(await sendWebhook(url, JSON.stringify(body))).toMatchObject({ status: 202 });
        return readStepRuns((await waitForWorkflowRuns(id, count)).id);
      };

      const filed = await start(1);
      const issues = await readJiraIssues(jira);
      expect(issues, JSON.stringify(filed)).toMatchObject([
        { projectId: "10001", summary: "checkout.json is late", priority: "Medium" },
      ]);
      expect(filed.filed).toMatchObject([{ output: { key: issues[0]!.key, url: issues[0]!.url } }]);

      await setJiraMode(jira, "expired");
      const refused = await start(2);
      expect(refused.issue).toMatchObject([
        { status: "handled_error", error: { code: "jira_credentials_invalid" } },
      ]);
      expect(refused.refused).toMatchObject([
        { output: { reason: expect.stringContaining("Jira is not connected") } },
      ]);
      expect(await readJiraIssues(jira)).toHaveLength(1);
    },
    TEST_TIMEOUT_MS,
  );
});
