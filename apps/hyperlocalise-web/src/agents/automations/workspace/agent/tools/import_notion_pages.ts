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
import { z } from "zod";

import { defineAgentTool } from "@/agents/_runtime/define-agent-tool";
import { updateWorkspaceAutomationRun } from "@/lib/agents/workspace-automations";
import { runImportNotionPages } from "@/lib/notion/import-notion-pages";

import type { WorkspaceOrchestratorSession } from "../context";

export function createImportNotionPagesTool(session: WorkspaceOrchestratorSession) {
  return defineAgentTool({
    description:
      "Import changed Notion pages and the rows of databases into the attached project as source files and open native translation jobs when configured.",
    inputSchema: z.object({
      summary: z.string().optional().describe("Optional operator note for the run record."),
    }),
    execute: async ({ summary }) => {
      const notion = session.automation.toolConfig.notion;
      if (!notion?.enabled) {
        throw new Error("import_notion_pages_not_configured");
      }

      const result = await runImportNotionPages({
        organizationId: session.organizationId,
        automation: session.automation,
        workflowRunId: session.run.id,
      });

      const output = {
        ...result,
        summary: summary?.trim() || undefined,
      };

      if (result.failed + result.unavailable.length > 0 && result.imported + result.skipped === 0) {
        session.terminalStatus = "failed";
        session.terminalError = "notion_import_failed";
      }

      session.stepResults.import_notion_pages = output;

      await updateWorkspaceAutomationRun({
        runId: session.run.id,
        organizationId: session.organizationId,
        outputSummary: {
          ...session.run.outputSummary,
          importNotionPages: output,
        },
      });

      return output;
    },
  });
}
