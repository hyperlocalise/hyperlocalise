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

import type { WorkspaceAutomationRecord } from "@/lib/agents/workspace-automation-types";

import { buildWorkspaceOrchestratorPlan, planHasActionableTool } from "./plan";

function automation(overrides: Partial<WorkspaceAutomationRecord> = {}): WorkspaceAutomationRecord {
  return {
    id: "automation-1",
    organizationId: "org-1",
    authorUserId: null,
    status: "active",
    name: "Test automation",
    instructions: "",
    model: "openai/gpt-6-luna",
    projectId: null,
    triggerConfig: { mode: "manual" },
    repositoryTarget: { kind: "none" },
    toolConfig: {},
    configVersion: 1,
    nextRunAt: null,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    ...overrides,
  };
}

describe("buildWorkspaceOrchestratorPlan", () => {
  it("orders workflow tools before notifications", () => {
    const plan = buildWorkspaceOrchestratorPlan(
      automation({
        projectId: "project-1",
        toolConfig: {
          github: {
            enabled: true,
            mode: "sync",
            pushSource: true,
            pullTranslations: false,
            validation: false,
          },
          slack: { enabled: true, channelId: "C123" },
        },
      }),
    );

    expect(plan.tools).toEqual(["run_github_workflows", "notify_slack"]);
  });

  it("plans import-only tools for Intercom automations", () => {
    const plan = buildWorkspaceOrchestratorPlan(
      automation({
        projectId: "project-1",
        toolConfig: {
          intercom: {
            enabled: true,
            restEndpoint: "us",
            helpCenterId: "hc-1",
            helpCenterLocales: ["en", "de"],
            sourceLocale: "en",
            targetLocales: [],
            collectionIds: [],
            includeDrafts: false,
            overwriteIntercomDrafts: false,
            existingTranslationPolicy: "seed_empty",
          },
        },
      }),
    );

    expect(plan.tools).toEqual(["import_intercom_articles"]);
  });

  it("keeps enabled notifications after the Intercom step", () => {
    const plan = buildWorkspaceOrchestratorPlan(
      automation({
        projectId: "project-1",
        toolConfig: {
          intercom: {
            enabled: true,
            restEndpoint: "us",
            helpCenterId: "hc-1",
            helpCenterLocales: ["en", "de"],
            sourceLocale: "en",
            targetLocales: [],
            collectionIds: [],
            includeDrafts: false,
            overwriteIntercomDrafts: false,
            existingTranslationPolicy: "seed_empty",
          },
          slack: { enabled: true, channelId: "C123" },
        },
      }),
    );

    expect(plan.tools).toEqual(["import_intercom_articles", "notify_slack"]);
  });

  it("plans push-only tools when operation is push_approved", () => {
    const plan = buildWorkspaceOrchestratorPlan(
      automation({
        projectId: "project-1",
        toolConfig: {
          intercom: {
            enabled: true,
            restEndpoint: "us",
            helpCenterId: "hc-1",
            helpCenterLocales: ["en", "de"],
            sourceLocale: "en",
            targetLocales: [],
            collectionIds: [],
            includeDrafts: false,
            overwriteIntercomDrafts: false,
            existingTranslationPolicy: "seed_empty",
          },
        },
      }),
      { operation: "push_approved" },
    );

    expect(plan.tools).toEqual(["push_intercom_translations"]);
  });

  it("keeps enabled notifications after an Intercom push", () => {
    const plan = buildWorkspaceOrchestratorPlan(
      automation({
        projectId: "project-1",
        toolConfig: {
          intercom: {
            enabled: true,
            restEndpoint: "us",
            helpCenterId: "hc-1",
            helpCenterLocales: ["en", "de"],
            sourceLocale: "en",
            targetLocales: [],
            collectionIds: [],
            includeDrafts: false,
            overwriteIntercomDrafts: false,
            existingTranslationPolicy: "seed_empty",
          },
          slack: { enabled: true, channelId: "C123" },
        },
      }),
      { operation: "push_approved" },
    );

    expect(plan.tools).toEqual(["push_intercom_translations", "notify_slack"]);
  });

  it("plans import-only tools for Sanity automations", () => {
    const plan = buildWorkspaceOrchestratorPlan(
      automation({
        projectId: "project-1",
        toolConfig: {
          sanity: {
            enabled: true,
            projectId: "proj-1",
            dataset: "production",
            documentTypes: ["article"],
            documentTypeModes: {},
            localeCatalog: {
              documentType: "locale",
              tagField: "tag",
              titleField: "name",
            },
            languages: ["en", "de"],
            languagesByType: {},
            sourceLocale: "en",
            targetLocales: ["de"],
            includeDrafts: true,
            overwriteSanityDrafts: true,
            existingTranslationPolicy: "seed_empty",
          },
        },
      }),
    );

    expect(plan.tools).toEqual(["import_sanity_documents"]);
  });

  it("plans push-only tools for Sanity when operation is push_approved", () => {
    const plan = buildWorkspaceOrchestratorPlan(
      automation({
        projectId: "project-1",
        toolConfig: {
          sanity: {
            enabled: true,
            projectId: "proj-1",
            dataset: "production",
            documentTypes: ["article"],
            documentTypeModes: {},
            localeCatalog: {
              documentType: "locale",
              tagField: "tag",
              titleField: "name",
            },
            languages: ["en", "de"],
            languagesByType: {},
            sourceLocale: "en",
            targetLocales: ["de"],
            includeDrafts: true,
            overwriteSanityDrafts: true,
            existingTranslationPolicy: "seed_empty",
          },
        },
      }),
      { operation: "push_approved" },
    );

    expect(plan.tools).toEqual(["push_sanity_translations"]);
  });

  it("plans Braze push-only tools when operation is push_approved", () => {
    const plan = buildWorkspaceOrchestratorPlan(
      automation({
        projectId: "project-1",
        toolConfig: {
          braze: {
            enabled: true,
            sourceLocale: "en",
            templateIds: [],
            contentBlockIds: [],
            existingTranslationPolicy: "seed_empty",
            overwriteWhenRemoteNewer: true,
          },
        },
      }),
      { operation: "push_approved" },
    );

    expect(plan.tools).toEqual(["push_braze_templates"]);
  });

  it("plans Braze campaign import by default and push when operation is push_approved", () => {
    const automationConfig = automation({
      projectId: "project-1",
      toolConfig: {
        brazeCampaigns: {
          enabled: true,
          sourceLocale: "en",
          campaignIds: [],
          canvasIds: [],
          existingTranslationPolicy: "seed_empty",
          overwriteWhenRemoteNewer: true,
        },
      },
    });

    expect(buildWorkspaceOrchestratorPlan(automationConfig).tools).toEqual([
      "import_braze_campaigns",
    ]);
    expect(
      buildWorkspaceOrchestratorPlan(automationConfig, { operation: "push_approved" }).tools,
    ).toEqual(["push_braze_campaigns"]);
  });

  it("puts contentful before github when template skill targets contentful", () => {
    const plan = buildWorkspaceOrchestratorPlan(
      automation({
        projectId: "project-1",
        toolConfig: {
          github: {
            enabled: true,
            mode: "sync",
            pushSource: true,
            pullTranslations: false,
            validation: false,
          },
          contentful: {
            enabled: true,
            connectionId: "conn-1",
            sourceLocale: "en",
            targetLocales: ["de"],
            contentTypeIds: [],
            fieldMode: "auto",
            overwriteDraftLocales: false,
            runQa: true,
            writeDrafts: true,
          },
        },
      }),
      { templateSkillId: "translate-contentful-article" },
    );

    expect(plan.tools).toEqual(["run_contentful_translation", "run_github_workflows"]);
  });

  it("returns no tools when nothing is enabled", () => {
    const plan = buildWorkspaceOrchestratorPlan(automation());
    expect(plan.tools).toEqual([]);
  });

  it("plans native TMS create then assign when both tools are enabled", () => {
    const plan = buildWorkspaceOrchestratorPlan(
      automation({
        projectId: "project-1",
        triggerConfig: { mode: "source_upload" },
        toolConfig: {
          createNativeTmsJob: {
            enabled: true,
            useProjectTargetLocales: true,
            targetLocales: [],
          },
          assignTranslateWithAgent: {
            enabled: true,
          },
        },
      }),
    );

    expect(plan.tools).toEqual(["create_native_tms_job", "assign_translate_with_agent"]);
  });

  it("plans create job only when Translate with agent is disabled", () => {
    const plan = buildWorkspaceOrchestratorPlan(
      automation({
        projectId: "project-1",
        triggerConfig: { mode: "source_upload" },
        toolConfig: {
          createNativeTmsJob: {
            enabled: true,
            useProjectTargetLocales: true,
            targetLocales: [],
          },
        },
      }),
    );

    expect(plan.tools).toEqual(["create_native_tms_job"]);
  });

  it("plans list_issues before create_issue when both are enabled", () => {
    const plan = buildWorkspaceOrchestratorPlan(
      automation({
        projectId: "project-1",
        toolConfig: {
          listIssues: { enabled: true },
          createIssue: { enabled: true },
          slack: { enabled: true, channelId: "C123" },
        },
      }),
    );

    expect(plan.tools).toEqual(["list_issues", "create_issue", "notify_slack"]);
  });

  it("includes use_semrush when a Semrush connection is enabled", () => {
    const plan = buildWorkspaceOrchestratorPlan(
      automation({
        toolConfig: {
          semrush: {
            enabled: true,
            connectionId: "11111111-1111-4111-8111-111111111111",
          },
          slack: { enabled: true, channelId: "C123" },
        },
      }),
    );

    expect(plan.tools).toEqual(["use_semrush", "notify_slack"]);
  });

  it("includes use_zernio when a Zernio connection is enabled", () => {
    const plan = buildWorkspaceOrchestratorPlan(
      automation({
        toolConfig: {
          zernio: {
            enabled: true,
            connectionId: "22222222-2222-4222-8222-222222222222",
          },
          slack: { enabled: true, channelId: "C123" },
        },
      }),
    );

    expect(plan.tools).toEqual(["use_zernio", "notify_slack"]);
  });

  it("includes use_mcp_server when an MCP server is chosen", () => {
    const toolConfig = { slack: { enabled: true, channelId: "C123" } };
    const connectionId = "33333333-3333-4333-8333-333333333333";

    expect(
      buildWorkspaceOrchestratorPlan(
        automation({ toolConfig: { ...toolConfig, mcp: { enabled: true, connectionId } } }),
      ).tools,
    ).toEqual(["use_mcp_server", "notify_slack"]);
    expect(
      buildWorkspaceOrchestratorPlan(
        automation({ toolConfig: { ...toolConfig, mcp: { enabled: false, connectionId } } }),
      ).tools,
    ).toEqual(["notify_slack"]);
  });

  it("includes use_ahrefs when Ahrefs is enabled", () => {
    const plan = buildWorkspaceOrchestratorPlan(
      automation({
        toolConfig: {
          ahrefs: {
            enabled: true,
            workosUserId: "user_workos",
          },
          slack: { enabled: true, channelId: "C123" },
        },
      }),
    );

    expect(plan.tools).toEqual(["use_ahrefs", "notify_slack"]);
  });

  it("includes use_gitlab_repository when GitLab is enabled", () => {
    const plan = buildWorkspaceOrchestratorPlan(
      automation({
        repositoryTarget: {
          kind: "gitlab",
          gitlabPathWithNamespace: "acme/web",
        },
        toolConfig: {
          gitlab: {
            enabled: true,
            workosUserId: "user_workos",
          },
          slack: { enabled: true, channelId: "C123" },
        },
      }),
    );

    expect(plan.tools).toEqual(["use_gitlab_repository", "notify_slack"]);
  });

  it("includes use_bitbucket_repository when Bitbucket is enabled", () => {
    const plan = buildWorkspaceOrchestratorPlan(
      automation({
        repositoryTarget: {
          kind: "bitbucket",
          bitbucketRepositoryFullName: "acme/web",
        },
        toolConfig: {
          bitbucket: { enabled: true },
          slack: { enabled: true, channelId: "C123" },
        },
      }),
    );

    expect(plan.tools).toEqual(["use_bitbucket_repository", "notify_slack"]);
  });

  it("plans use_crowdin after GitHub tools when a Crowdin project is enabled", () => {
    const plan = buildWorkspaceOrchestratorPlan(
      automation({
        toolConfig: {
          github: {
            enabled: true,
            mode: "agent",
            pushSource: false,
            pullTranslations: false,
            validation: false,
          },
          crowdin: {
            enabled: true,
            projectId: "ext:crowdin:42",
          },
          slack: { enabled: true, channelId: "C123" },
        },
      }),
    );

    expect(plan.tools).toEqual(["use_github_repository", "use_crowdin", "notify_slack"]);
  });

  it("includes use_crowdin when a Crowdin project is enabled", () => {
    const plan = buildWorkspaceOrchestratorPlan(
      automation({
        toolConfig: {
          crowdin: {
            enabled: true,
            projectId: "ext:crowdin:42",
          },
          slack: { enabled: true, channelId: "C123" },
        },
      }),
    );

    expect(plan.tools).toEqual(["use_crowdin", "notify_slack"]);
  });

  it("includes use_web_search when Web Search is enabled", () => {
    const plan = buildWorkspaceOrchestratorPlan(
      automation({
        toolConfig: {
          webSearch: { enabled: true, provider: "auto" },
          slack: { enabled: true, channelId: "C123" },
        },
      }),
    );

    expect(plan.tools).toEqual(["use_web_search", "notify_slack"]);
  });

  it("includes notify_github_comment when GitHub comments are enabled", () => {
    const plan = buildWorkspaceOrchestratorPlan(
      automation({
        repositoryTarget: {
          kind: "github",
          githubInstallationRepositoryId: "repo-1",
        },
        toolConfig: {
          github: {
            enabled: true,
            mode: "agent",
            pushSource: false,
            pullTranslations: false,
            validation: false,
          },
          githubComment: { enabled: true },
        },
      }),
    );

    expect(plan.tools).toEqual(["use_github_repository", "notify_github_comment"]);
  });

  it("does not plan recall_memory when knowledge is enabled", () => {
    const plan = buildWorkspaceOrchestratorPlan(
      automation({
        projectId: "project-1",
        toolConfig: {
          github: {
            enabled: true,
            mode: "sync",
            pushSource: true,
            pullTranslations: false,
            validation: false,
          },
          slack: { enabled: true, channelId: "C123" },
          knowledge: { enabled: true },
        },
      }),
    );

    expect(plan.tools).toEqual(["run_github_workflows", "notify_slack"]);
  });

  it("does not plan save_memory: the save tool no longer exists", () => {
    const plan = buildWorkspaceOrchestratorPlan(
      automation({
        projectId: "project-1",
        toolConfig: {
          github: {
            enabled: true,
            mode: "sync",
            pushSource: true,
            pullTranslations: false,
            validation: false,
          },
          slack: { enabled: true, channelId: "C123" },
          knowledge: { enabled: true },
        },
      }),
    );

    expect(plan.tools).toEqual(["run_github_workflows", "notify_slack"]);
  });

  it("doesn't plan recall_memory when knowledge is enabled", () => {
    const plan = buildWorkspaceOrchestratorPlan(
      automation({
        toolConfig: {
          knowledge: { enabled: true },
        },
      }),
    );

    expect(plan.tools).not.toContain("recall_memory");
  });

  it("plans Mailchimp import by default and push when operation is push_approved", () => {
    const automationConfig = automation({
      projectId: "project-1",
      toolConfig: {
        mailchimp: {
          enabled: true,
          workosUserId: "user_workos",
          sourceLocale: "en",
          campaignIds: [],
          templateIds: [],
          existingTranslationPolicy: "seed_empty",
          overwriteWhenRemoteNewer: true,
        },
      },
    });

    expect(buildWorkspaceOrchestratorPlan(automationConfig).tools).toEqual([
      "import_mailchimp_content",
    ]);
    expect(
      buildWorkspaceOrchestratorPlan(automationConfig, { operation: "push_approved" }).tools,
    ).toEqual(["push_mailchimp_content"]);
  });
});

describe("planHasActionableTool", () => {
  it("is false when only knowledge recall is enabled", () => {
    const plan = buildWorkspaceOrchestratorPlan(
      automation({ toolConfig: { knowledge: { enabled: true } } }),
    );

    expect(plan.tools).toEqual([]);
    expect(planHasActionableTool(plan)).toBe(false);
  });

  it("is true when a notification tool is planned alongside disabled memory execution", () => {
    const plan = buildWorkspaceOrchestratorPlan(
      automation({
        projectId: "project-1",
        toolConfig: {
          slack: { enabled: true, channelId: "C123" },
          knowledge: { enabled: true },
        },
      }),
    );

    expect(plan.tools).toEqual(["notify_slack"]);
    expect(planHasActionableTool(plan)).toBe(true);
  });

  it("is false for an empty plan", () => {
    expect(planHasActionableTool(buildWorkspaceOrchestratorPlan(automation()))).toBe(false);
  });

  it("is false when only knowledge recall is enabled, with no other tool", () => {
    const plan = buildWorkspaceOrchestratorPlan(
      automation({ toolConfig: { knowledge: { enabled: true } } }),
    );

    expect(plan.tools).toEqual([]);
    expect(planHasActionableTool(plan)).toBe(false);
  });
});
