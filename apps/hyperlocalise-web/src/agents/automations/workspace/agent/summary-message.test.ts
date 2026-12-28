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
import { describe, expect, it } from "vite-plus/test";

import type { WorkspaceOrchestratorSession } from "./context";
import {
  buildOrchestratorRunSummaryMessage,
  describeRunError,
  resolveNotificationOutcome,
} from "./summary-message";

function createSession(
  overrides: Partial<WorkspaceOrchestratorSession> = {},
): WorkspaceOrchestratorSession {
  return {
    organizationId: "org-1",
    automation: {
      id: "auto-1",
      organizationId: "org-1",
      authorUserId: null,
      status: "active",
      name: "Translate on source upload",
      instructions: "",
      projectId: "project-1",
      triggerConfig: { mode: "source_upload" },
      repositoryTarget: { kind: "none" },
      toolConfig: {},
      model: "openai/gpt-6-luna",
      configVersion: 1,
      nextRunAt: null,
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    },
    run: {
      id: "run-1",
      automationId: "auto-1",
      organizationId: "org-1",
      status: "succeeded",
      triggerSource: "source_upload",
      idempotencyKey: null,
      outputSummary: {},
      inputSnapshot: {},
      error: null,
      githubRepositoryAutomationJobId: null,
      startedAt: null,
      completedAt: null,
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    },
    plan: { tools: ["create_native_tms_job", "assign_translate_with_agent", "notify_slack"] },
    repository: null,
    composedInstructions: "",
    stepResults: {},
    terminalStatus: "succeeded",
    terminalError: null,
    ...overrides,
  };
}

describe("resolveNotificationOutcome", () => {
  it("treats in-loop running status without terminalStatus as completed", () => {
    const session = createSession({
      terminalStatus: null,
      run: {
        ...createSession().run,
        status: "running",
        error: null,
      },
    });

    expect(resolveNotificationOutcome(session)).toBe("completed");
  });

  it("returns failed when a terminal error is present", () => {
    const session = createSession({
      terminalStatus: null,
      terminalError: "native_tms_job_missing",
      run: {
        ...createSession().run,
        status: "running",
      },
    });

    expect(resolveNotificationOutcome(session)).toBe("failed");
  });
});

describe("describeRunError", () => {
  it.each([
    ["customer_io_import_failed", "Couldn't import the content from Customer.io."],
    ["google_drive_push_failed", "Couldn't send the translations to Google Drive."],
    ["some_new_code", "Some new code."],
    ["Slack said no.", "Slack said no."],
  ])("puts %s in words", (error, words) => {
    expect(describeRunError(error)).toBe(words);
  });
});

describe("buildOrchestratorRunSummaryMessage", () => {
  const job = {
    jobId: "job_a8e92d25",
    sourceFileId: "file_3b017712",
    targetLocales: ["de-DE", "vi-VN"],
  };
  const context = {
    workspaceName: "Acme",
    automationUrl: "https://app.example.com/org/acme/automations/auto-1",
    projectName: "Online shop",
    sourceFilename: "notes.md",
  };

  it("says what happened, what is next and the facts, without ids", () => {
    const message = buildOrchestratorRunSummaryMessage(
      createSession({
        terminalStatus: null,
        run: { ...createSession().run, status: "running" },
        stepResults: {
          create_native_tms_job: job,
          assign_translate_with_agent: { jobId: job.jobId, enqueued: true },
        },
      }),
      context,
    );

    expect(message).toBe(
      [
        "🟢 **Automation done:** Translate on source upload",
        "The agent is translating it now.",
        "`notes.md` · 🇩🇪 German (Germany) · 🇻🇳 Vietnamese (Vietnam) · Online shop",
      ].join("\n\n"),
    );
  });

  it("says why it failed, also when the names could not be loaded", () => {
    const message = buildOrchestratorRunSummaryMessage(
      createSession({ terminalStatus: "failed", terminalError: "native_tms_job_missing" }),
    );

    expect(message).toBe(
      "🔴 **Automation failed:** Translate on source upload\n\nThe job it made can't be found any more.",
    );
  });

  it("prefers github repository digests when present", () => {
    const message = buildOrchestratorRunSummaryMessage(
      createSession({
        stepResults: {
          use_github_repository: {
            digest: "Daily digest: 3 PRs merged.",
          },
        },
      }),
    );

    expect(message).toBe("Daily digest: 3 PRs merged.");
  });

  it("prefers gitlab repository digests when GitHub is absent", () => {
    const message = buildOrchestratorRunSummaryMessage(
      createSession({
        stepResults: {
          use_gitlab_repository: {
            digest: "GitLab digest: 2 MRs merged.",
          },
        },
      }),
    );

    expect(message).toBe("GitLab digest: 2 MRs merged.");
  });

  it("prefers the github digest when both GitHub and GitLab ran", () => {
    const message = buildOrchestratorRunSummaryMessage(
      createSession({
        stepResults: {
          use_github_repository: {
            digest: "GitHub digest wins.",
          },
          use_gitlab_repository: {
            digest: "GitLab digest should lose.",
          },
        },
      }),
    );

    expect(message).toBe("GitHub digest wins.");
  });

  it("prefers the github digest alone when Crowdin also ran", () => {
    const message = buildOrchestratorRunSummaryMessage(
      createSession({
        stepResults: {
          use_github_repository: {
            digest:
              "## Translation Review Results\n\n**Keys reviewed**: 0\n**Issues found**: 0 high priority / 0 medium priority / 0 low priority\n\n### High Priority (P0)\n\nNone.",
          },
          use_crowdin: {
            summary: "### `btn.save` · `de-DE`\n- **Glossary:** Save → Speichern",
          },
        },
      }),
    );

    expect(message).toBe(
      "## Translation Review Results\n\n**Keys reviewed**: 0\n**Issues found**: 0 high priority / 0 medium priority / 0 low priority\n\n### High Priority (P0)\n\nNone.",
    );
  });

  it("returns the Crowdin summary when there is no GitHub digest", () => {
    const message = buildOrchestratorRunSummaryMessage(
      createSession({
        stepResults: {
          use_crowdin: {
            summary: "Glossary prefers Speichern for Save.",
          },
        },
      }),
    );

    expect(message).toBe("Glossary prefers Speichern for Save.");
  });
});
