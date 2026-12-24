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
 * Linear issues that nobody files by hand: a visual workflow asks Linear's API for one, and an
 * automation uses Linear's MCP server. qa-linear-issues.e2e.ts has the ones a person files.
 */
import { randomUUID } from "node:crypto";

import { eq } from "drizzle-orm";
import { describe, expect, it } from "vite-plus/test";

import { automationDetailPageContentMessages as detailMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/automations/_components/automation-detail-page-content.messages";
import { db, schema } from "@/lib/database/client";

import { e2eUrl } from "../constants";
import { getE2ePage, loginAsAdmin, useE2eBrowser } from "../fixtures/browser";
import { formButton, openAutomation, waitForAutomationRuns } from "../helpers/automation-fixture";
import { seedSourceFile } from "../helpers/content-editor-fixture";
import { provisionNativeProjectFixture } from "../helpers/issue-sheet-fixture";
import {
  openLinearAccount,
  readLinearIssues,
  setLinearMode,
  type LinearTeam,
} from "../helpers/linear-fixture";
import { uiText } from "../helpers/ui-text";
import { readStepStatuses, recordStep, workflowRequest } from "../helpers/visual-workflow-fixture";
import { openMcpServer, readMcpToolCalls, readWebhooks } from "../helpers/webhook-fixture";
import { provisionWorkflowWorkspace } from "../helpers/workflow-run-fixture";

const TEST_TIMEOUT_MS = 300_000;
const FRENCH = "fr-FR";

describe("Linear issues without a person", () => {
  useE2eBrowser();

  // @journey flow.linear > flow.http > flow.qa
  it(
    "files an issue from a workflow when a file fails its quality check, and none when it passes",
    async () => {
      const { page, project, publish } = await provisionWorkflowWorkspace("Linear workflow E2E");
      const team: LinearTeam = { id: randomUUID(), key: "LOC", name: "Localization" };
      const apiKey = `lin_api_${randomUUID()}`;
      const linear = await openLinearAccount(apiKey, [team]);
      const credential = await workflowRequest(page, project, "POST", "credentials", {
        name: "Linear",
        value: apiKey,
      });
      expect(credential.status, JSON.stringify(credential.body)).toBe(201);
      const { id: credentialId } = credential.body.credential as { id: string };

      const { run } = await publish(
        "File failed checks in Linear",
        [
          {
            id: "check",
            type: "action.run_qa",
            config: {
              projectId: project.projectId,
              sourceFileId: "{{ trigger.body.fileId }}",
              targetLocales: FRENCH,
            },
          },
          { id: "gate", type: "logic.if", config: { condition: "{{ nodes.check.passed }}" } },
          {
            id: "ticket",
            type: "action.http",
            config: {
              method: "POST",
              url: "https://api.linear.app/graphql",
              bodyType: "json",
              body: JSON.stringify({
                query:
                  "mutation IssueCreate($input: IssueCreateInput!) { issueCreate(input: $input) { success issue { identifier url } } }",
                variables: {
                  input: {
                    teamId: team.id,
                    title: "{{ nodes.check.errorCount }} errors in {{ trigger.body.name }}",
                    description: "{{ trigger.body.note }}",
                  },
                },
              }),
              // Linear takes a personal API key without "Bearer".
              auth: { type: "api_key", headerName: "Authorization", credentialId },
            },
          },
          recordStep("filed", {
            identifier: "{{ nodes.ticket.json.data.issueCreate.issue.identifier }}",
          }),
          recordStep("ship", { outcome: "shipped" }),
        ],
        [
          ["trigger", "check"],
          ["check", "gate"],
          ["gate", "ship", "true"],
          ["gate", "ticket", "false"],
          ["ticket", "filed"],
        ],
      );
      const seed = (name: string, text: string) =>
        seedSourceFile(project, `locales/en/${name}.json`, [
          { key: `${name}.greeting`, sourceText: "Welcome back, {name}", text },
        ]);
      const broken = await seed("broken", "Bon retour");
      const good = await seed("good", "Bon retour, {name}");
      // Quotes and new lines must not break the JSON that Linear gets.
      const note = 'The "name" placeholder is gone.\n\n```\nBon retour\n```';

      const failing = { fileId: broken.storedFileId, name: "broken.json", note };
      const filed = await run(failing);
      expect(filed, JSON.stringify(filed.steps)).toMatchObject({ status: "succeeded" });
      expect(filed.steps.check).toMatchObject([{ output: { passed: false, errorCount: 1 } }]);
      expect(filed.steps.filed).toMatchObject([{ output: { identifier: "LOC-1" } }]);
      const issue = { teamId: team.id, title: "1 errors in broken.json", description: note };
      expect(await readLinearIssues(linear)).toMatchObject([issue]);

      const passed = await run({ fileId: good.storedFileId, name: "good.json", note });
      expect(passed.steps.check).toMatchObject([{ output: { passed: true } }]);
      expect(await readStepStatuses(passed.runId)).toMatchObject({
        ship: "succeeded",
        ticket: "skipped",
      });

      // Linear refuses the key, for example because someone deleted it. A person must look at the run,
      // because sending a request again could make a second issue.
      await setLinearMode(linear, "expired");
      const refused = await run(failing);
      expect(refused.status).toBe("needs_attention");
      expect(refused.steps.ticket?.at(-1)).toMatchObject({ error: { code: "needs_attention" } });
      expect(refused.steps.filed ?? []).not.toContainEqual(
        expect.objectContaining({ status: "succeeded" }),
      );
      expect(await readLinearIssues(linear)).toHaveLength(1);
      expect(JSON.stringify([filed.steps, refused.steps])).not.toContain(apiKey);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey flow.automation.linear > flow.automation.mcp
  it(
    "files an issue from an automation with Linear's MCP server, with only the tool an admin allowed",
    async () => {
      const page = getE2ePage();
      const owner = await loginAsAdmin(page);
      const project = await provisionNativeProjectFixture(owner, "Linear automation E2E");
      const token = `lin_api_${randomUUID()}`;
      // A stand-in for https://mcp.linear.app/mcp, which has tools for much more than new issues.
      const server = await openMcpServer({
        token,
        tools: [
          {
            name: "create_issue",
            title: "Create issue",
            description: "Creates a Linear issue.",
            answer: "Created LOC-7.",
          },
          {
            name: "delete_issue",
            title: "Delete issue",
            description: "Deletes a Linear issue.",
            answer: "Deleted.",
          },
        ],
      });
      const connections = `/api/orgs/${project.organizationSlug}/mcp-server-connections`;
      const created = await page.request.post(e2eUrl(connections), {
        data: {
          displayName: "Linear",
          serverUrl: server.url,
          authKind: "bearer",
          bearerToken: token,
        },
      });
      expect(created.status(), await created.text()).toBe(201);
      const { mcpServerConnection } = (await created.json()) as {
        mcpServerConnection: { id: string };
      };
      const allowed = await page.request.patch(e2eUrl(`${connections}/${mcpServerConnection.id}`), {
        data: { allowedTools: ["create_issue"] },
      });
      expect(allowed.status(), await allowed.text()).toBe(200);

      const ticket = { team: "Localization", title: "French launch page is late" };
      const [automation] = await db
        .insert(schema.workspaceAutomations)
        .values({
          organizationId: project.organizationId,
          authorUserId: project.userId,
          projectId: project.projectId,
          name: "Report late work in Linear",
          instructions: `MOCK_AI_CALL_TOOL create_issue ${JSON.stringify(ticket)}`,
          triggerConfig: { mode: "manual" },
          repositoryTarget: { kind: "none" },
          toolConfig: { mcp: { enabled: true, connectionId: mcpServerConnection.id } },
        })
        .returning({ id: schema.workspaceAutomations.id });
      const { id } = automation!;
      await openAutomation(page, project.organizationSlug, id);
      const runNow = async (count: number) => {
        await formButton(page, uiText(detailMessages.runNow)).click({ timeout: 30_000 });
        return waitForAutomationRuns(id, count);
      };

      expect(await runNow(1)).toMatchObject({
        status: "succeeded",
        error: null,
        output: {
          orchestratorStepResults: {
            use_mcp_server: { summary: expect.stringContaining("Created LOC-7.") },
          },
        },
      });
      // Once, with what the instructions asked for.
      expect(await readMcpToolCalls(server)).toEqual(["create_issue"]);
      const sent = (await readWebhooks(server)).find(({ body }) => body.includes('"tools/call"'));
      expect(JSON.parse(sent!.body)).toMatchObject({ params: { arguments: ticket } });

      await db
        .update(schema.workspaceAutomations)
        .set({ instructions: 'MOCK_AI_CALL_TOOL delete_issue {"id":"LOC-7"}' })
        .where(eq(schema.workspaceAutomations.id, id));
      expect(await runNow(2)).toMatchObject({
        output: {
          orchestratorStepResults: {
            use_mcp_server: { summary: expect.stringContaining("No such tool: delete_issue") },
          },
        },
      });
      expect(await readMcpToolCalls(server)).toEqual(["create_issue"]);
    },
    TEST_TIMEOUT_MS,
  );
});
