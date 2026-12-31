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
vi.mock("@/lib/flags/external-tms-access", () => import("@/lib/flags/external-tms-access.fixture"));

import "dotenv/config";

import { eq } from "drizzle-orm";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";

const pipesMocks = vi.hoisted(() => ({
  getAhrefsPipesConnectionStatus: vi.fn(),
  getEmailPipesConnectionStatus: vi.fn(),
  getGitLabPipesConnectionStatus: vi.fn(),
  resolveBitbucketCredentialOwner: vi.fn(
    async (..._args: unknown[]): Promise<string | null> => null,
  ),
}));

const { enqueueAutomationRunStartedActivityMock } = vi.hoisted(() => ({
  enqueueAutomationRunStartedActivityMock: vi.fn(),
}));

vi.mock("@/lib/activity-log/job-automation-events", () => ({
  enqueueAutomationRunStartedActivity: enqueueAutomationRunStartedActivityMock,
}));

vi.mock("@/lib/ahrefs/pipes", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/ahrefs/pipes")>();
  return {
    ...actual,
    getAhrefsPipesConnectionStatus: (...args: unknown[]) =>
      pipesMocks.getAhrefsPipesConnectionStatus(...args),
  };
});

vi.mock("@/lib/email/pipes", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/email/pipes")>();
  return {
    ...actual,
    getEmailPipesConnectionStatus: (...args: unknown[]) =>
      pipesMocks.getEmailPipesConnectionStatus(...args),
  };
});

vi.mock("@/lib/gitlab/pipes", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/gitlab/pipes")>();
  return {
    ...actual,
    getGitLabPipesConnectionStatus: (...args: unknown[]) =>
      pipesMocks.getGitLabPipesConnectionStatus(...args),
  };
});

vi.mock("@/lib/bitbucket/pipes", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/bitbucket/pipes")>();
  return {
    ...actual,
    resolveBitbucketCredentialOwner: (...args: unknown[]) =>
      pipesMocks.resolveBitbucketCredentialOwner(...args),
  };
});

import { db, schema } from "@/lib/database/client";
import type { OrganizationMembershipRole } from "@/lib/database/types";
import { ok, type Result } from "@/lib/primitives/result/results";
import { uniqueTestProjectIdentifier } from "@/lib/projects/issue-identifier/test-project-identifier";
import { encodeProviderProjectId } from "@/lib/providers/jobs/tms-provider-resource-id";
import {
  encryptProviderCredential,
  unwrapProviderCredentialCrypto,
} from "@/lib/security/provider-credential-crypto";
import { createSemrushConnection } from "@/lib/semrush/connections";

import { claimGithubRepositoryAutomationJob } from "./github/github-repository-automation-jobs";
import {
  createWorkspaceAutomation,
  createWorkspaceAutomationRun,
  getWorkspaceAutomationById,
  listDueContentfulWorkspaceAutomations,
  listDueWorkspaceAutomations,
  listWorkspaceAutomations,
  listWorkspaceAutomationRuns,
  pauseWorkspaceAutomation,
  updateWorkspaceAutomation,
  updateWorkspaceAutomationRun,
} from "./workspace-automations";
import {
  formatWorkspaceAutomationAuthorName,
  hoistLegacyWorkspaceAutomationProjectId,
  workspaceAutomationConfigSchema,
} from "./workspace-automation-types";

const organizationIds: string[] = [];

function expectOk<T, E>(result: Result<T, E>): T {
  if (!result.ok) {
    throw new Error("expected ok result");
  }
  return result.value;
}

async function seedWorkspaceAutomationScope() {
  const organizationId = crypto.randomUUID();
  const userId = crypto.randomUUID();
  const numericSuffix = BigInt(`0x${crypto.randomUUID().replaceAll("-", "").slice(0, 12)}`)
    .toString()
    .slice(0, 12);
  const githubInstallationId = `7${numericSuffix}`;
  const githubRepositoryId = `6${numericSuffix}`;
  const projectId = `project-${organizationId.slice(0, 8)}`;

  organizationIds.push(organizationId);

  await db.insert(schema.organizations).values({
    id: organizationId,
    workosOrganizationId: `org_${organizationId}`,
    slug: `workspace-automation-${organizationId.slice(0, 8)}`,
    name: "Workspace Automation Test Org",
  });

  await db.insert(schema.users).values({
    id: userId,
    workosUserId: `user_${userId}`,
    email: `${userId}@example.test`,
    firstName: "Ada",
    lastName: "Lovelace",
  });

  await db.insert(schema.projects).values({
    id: projectId,
    identifier: uniqueTestProjectIdentifier(),
    organizationId,
    createdByUserId: userId,
    name: "Website",
  });

  await db.insert(schema.githubInstallations).values({
    organizationId,
    githubInstallationId,
    githubAppId: "123",
    accountLogin: "hyperlocalise",
    accountType: "Organization",
  });

  const [repository] = await db
    .insert(schema.githubInstallationRepositories)
    .values({
      organizationId,
      githubInstallationId,
      githubRepositoryId,
      owner: "hyperlocalise",
      name: "web",
      fullName: "hyperlocalise/web",
      private: false,
      archived: false,
      defaultBranch: "main",
      enabled: true,
    })
    .returning();

  if (!repository) {
    throw new Error("failed to seed github installation repository");
  }

  return {
    organizationId,
    userId,
    projectId,
    githubInstallationId,
    githubRepositoryId,
    githubInstallationRepositoryId: repository.id,
  };
}

async function seedWorkspaceMember(input: {
  organizationId: string;
  role: OrganizationMembershipRole;
  firstName?: string;
  lastName?: string;
  invited?: boolean;
  pending?: boolean;
  replacing?: boolean;
}) {
  const userId = crypto.randomUUID();
  await db.insert(schema.users).values({
    id: userId,
    workosUserId: input.invited ? `invited_user_${userId}` : `user_${userId}`,
    email: `${userId}@example.test`,
    firstName: input.firstName ?? "Grace",
    lastName: input.lastName ?? "Hopper",
  });
  await db.insert(schema.organizationMemberships).values({
    organizationId: input.organizationId,
    userId,
    role: input.role,
    workosMembershipId: input.pending
      ? null
      : input.replacing
        ? `replacing:${userId}`
        : `membership_${userId}`,
  });
  return userId;
}

describe("workspaceAutomationConfigSchema web search", () => {
  it("defaults the provider to auto and accepts perplexity or exa", () => {
    expect(
      workspaceAutomationConfigSchema.parse({
        toolConfig: { webSearch: { enabled: true } },
      }).toolConfig.webSearch,
    ).toEqual({ enabled: true, provider: "auto" });

    expect(
      workspaceAutomationConfigSchema.parse({
        toolConfig: { webSearch: { enabled: true, provider: "perplexity" } },
      }).toolConfig.webSearch,
    ).toEqual({ enabled: true, provider: "perplexity" });

    expect(
      workspaceAutomationConfigSchema.parse({
        toolConfig: { webSearch: { enabled: true, provider: "exa" } },
      }).toolConfig.webSearch,
    ).toEqual({ enabled: true, provider: "exa" });
  });
});

describe("workspaceAutomationConfigSchema native TMS tools", () => {
  it("migrates legacy translation toolConfig into create and assign tools", () => {
    const config = workspaceAutomationConfigSchema.parse({
      triggerConfig: { mode: "source_upload" },
      repositoryTarget: { kind: "none" },
      toolConfig: {
        translation: {
          enabled: true,
          useProjectTargetLocales: false,
          targetLocales: ["ja-JP"],
        },
      },
    });

    expect(config.toolConfig).toMatchObject({
      createNativeTmsJob: {
        enabled: true,
        useProjectTargetLocales: false,
        targetLocales: ["ja-JP"],
      },
      assignTranslateWithAgent: {
        enabled: true,
      },
    });
    expect(config.toolConfig).not.toHaveProperty("translation");
  });
});

describe("hoistLegacyWorkspaceAutomationProjectId", () => {
  it("hoists when every legacy tool projectId agrees", () => {
    expect(
      hoistLegacyWorkspaceAutomationProjectId({
        contentful: { projectId: "project-a" },
        translation: { projectId: "project-a" },
        github: { projectId: "project-a" },
      }),
    ).toBe("project-a");
  });

  it("hoists the only non-empty legacy tool projectId", () => {
    expect(
      hoistLegacyWorkspaceAutomationProjectId({
        contentful: { enabled: true },
        github: { projectId: "project-b" },
      }),
    ).toBe("project-b");
  });

  it("refuses to hoist when legacy tool projectIds conflict", () => {
    expect(
      hoistLegacyWorkspaceAutomationProjectId({
        contentful: { projectId: "project-contentful" },
        translation: { projectId: "project-header" },
        github: { projectId: "project-header" },
      }),
    ).toBeNull();
  });
});

describe("formatWorkspaceAutomationAuthorName", () => {
  it("prefers a full name, then email, then null", () => {
    expect(
      formatWorkspaceAutomationAuthorName({
        firstName: "Ada",
        lastName: "Lovelace",
        email: "ada@example.test",
      }),
    ).toBe("Ada Lovelace");
    expect(
      formatWorkspaceAutomationAuthorName({
        firstName: null,
        lastName: null,
        email: "hopper@example.test",
      }),
    ).toBe("hopper@example.test");
    expect(
      formatWorkspaceAutomationAuthorName({
        firstName: "  ",
        lastName: "",
        email: "  ",
      }),
    ).toBeNull();
    expect(formatWorkspaceAutomationAuthorName(null)).toBeNull();
  });
});

describe("workspace automations", () => {
  beforeAll(async () => {
    await db.$client.query("select 1");
  });

  beforeEach(() => {
    enqueueAutomationRunStartedActivityMock.mockClear();
    pipesMocks.getAhrefsPipesConnectionStatus.mockResolvedValue(
      ok({
        connected: false,
        needsReauthorization: false,
        apiKeyLast4: null,
      }),
    );
    pipesMocks.getEmailPipesConnectionStatus.mockResolvedValue(
      ok({
        connected: false,
        needsReauthorization: false,
        apiKeyLast4: null,
      }),
    );
    pipesMocks.getGitLabPipesConnectionStatus.mockResolvedValue(
      ok({
        connected: false,
        needsReauthorization: false,
        apiKeyLast4: null,
      }),
    );
  });

  afterEach(async () => {
    for (const organizationId of organizationIds.splice(0)) {
      await db.delete(schema.organizations).where(eq(schema.organizations.id, organizationId));
    }
  });

  it("does not collapse conflicting legacy tool projectIds onto one automation project", async () => {
    const scope = await seedWorkspaceAutomationScope();
    const otherProjectId = `project-other-${scope.organizationId.slice(0, 8)}`;
    await db.insert(schema.projects).values({
      id: otherProjectId,
      organizationId: scope.organizationId,
      createdByUserId: scope.userId,
      name: "Contentful Project",
    });

    const [row] = await db
      .insert(schema.workspaceAutomations)
      .values({
        organizationId: scope.organizationId,
        authorUserId: scope.userId,
        status: "active",
        name: "Legacy mismatched projects",
        instructions: "Translate Contentful and sync GitHub.",
        projectId: null,
        triggerConfig: { mode: "manual" },
        repositoryTarget: {
          kind: "github",
          githubInstallationRepositoryId: scope.githubInstallationRepositoryId,
        },
        githubInstallationRepositoryId: scope.githubInstallationRepositoryId,
        toolConfig: {
          contentful: {
            enabled: true,
            connectionId: crypto.randomUUID(),
            projectId: otherProjectId,
            sourceLocale: "en",
            targetLocales: ["fr"],
          },
          github: {
            enabled: true,
            mode: "sync",
            projectId: scope.projectId,
            pushSource: true,
            pullTranslations: false,
            validation: false,
          },
        },
      })
      .returning();

    const automation = await getWorkspaceAutomationById({
      automationId: row!.id,
      organizationId: scope.organizationId,
    });

    // Fail closed: do not prefer Contentful (or any tool) and retarget GitHub.
    expect(automation?.projectId).toBeNull();
  });

  it("creates automations with safe defaults and serializes next-run storage", async () => {
    const scope = await seedWorkspaceAutomationScope();
    const nextRunAt = new Date("2026-06-01T12:00:00.000Z");

    const automation = expectOk(
      await createWorkspaceAutomation({
        organizationId: scope.organizationId,
        authorUserId: scope.userId,
        name: "Refresh repository translations",
        instructions: "Pull the latest source strings and prepare translation updates.",
        nextRunAt,
      }),
    );

    expect(automation).toMatchObject({
      organizationId: scope.organizationId,
      authorUserId: scope.userId,
      authorName: "Ada Lovelace",
      status: "active",
      name: "Refresh repository translations",
      model: "openai/gpt-6-luna",
      triggerConfig: { mode: "manual" },
      repositoryTarget: { kind: "none" },
      toolConfig: {},
      configVersion: 1,
      nextRunAt: nextRunAt.toISOString(),
    });

    const [listed] = await listWorkspaceAutomations({ organizationId: scope.organizationId });
    expect(listed?.id).toBe(automation.id);
    expect(listed?.authorName).toBe("Ada Lovelace");
  });

  it("rejects enabled GitHub tools without project and repository config", async () => {
    const scope = await seedWorkspaceAutomationScope();

    const missingRepositoryTarget = await createWorkspaceAutomation({
      organizationId: scope.organizationId,
      authorUserId: scope.userId,
      name: "Broken GitHub automation",
      instructions: "Run GitHub automation.",
      projectId: scope.projectId,
      toolConfig: {
        github: {
          enabled: true,
          mode: "sync",
          pushSource: true,
          pullTranslations: false,
          validation: false,
        },
      },
    });
    expect(missingRepositoryTarget.ok).toBe(false);
    if (missingRepositoryTarget.ok) {
      throw new Error("expected validation error");
    }
    expect(missingRepositoryTarget.error.code).toBe("github_repository_target_required");

    const missingProject = await createWorkspaceAutomation({
      organizationId: scope.organizationId,
      authorUserId: scope.userId,
      name: "Broken GitHub automation",
      instructions: "Run GitHub automation.",
      repositoryTarget: {
        kind: "github",
        githubInstallationRepositoryId: scope.githubInstallationRepositoryId,
      },
      toolConfig: {
        github: {
          enabled: true,
          mode: "sync",
          pushSource: true,
          pullTranslations: false,
          validation: false,
        },
      },
    });
    expect(missingProject.ok).toBe(false);
    if (missingProject.ok) {
      throw new Error("expected validation error");
    }
    expect(missingProject.error.code).toBe("project_required");
  });

  it("creates GitHub agent automations with a push trigger and comment tool", async () => {
    const scope = await seedWorkspaceAutomationScope();

    const automation = expectOk(
      await createWorkspaceAutomation({
        organizationId: scope.organizationId,
        authorUserId: scope.userId,
        name: "Notify on push blockers",
        instructions: "Review localisation risk on this push.",
        triggerConfig: { mode: "github", branches: ["main"] },
        repositoryTarget: {
          kind: "github",
          githubInstallationRepositoryId: scope.githubInstallationRepositoryId,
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

    expect(automation.triggerConfig).toEqual({ mode: "github", branches: ["main"] });
    expect(automation.toolConfig.github).toMatchObject({ enabled: true, mode: "agent" });
    expect(automation.toolConfig.githubComment).toEqual({ enabled: true });
  });

  it("creates GitHub agent automations with push and pull request events", async () => {
    const scope = await seedWorkspaceAutomationScope();

    const automation = expectOk(
      await createWorkspaceAutomation({
        organizationId: scope.organizationId,
        authorUserId: scope.userId,
        name: "Notify on push blockers",
        instructions: "Review localisation risk on this pull request.",
        triggerConfig: { mode: "github", branches: ["main"], events: ["push", "pull_request"] },
        repositoryTarget: {
          kind: "github",
          githubInstallationRepositoryId: scope.githubInstallationRepositoryId,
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

    expect(automation.triggerConfig).toEqual({
      mode: "github",
      branches: ["main"],
      events: ["push", "pull_request"],
    });
  });

  it("rejects scheduled automations without a GitHub or Contentful workflow", async () => {
    const scope = await seedWorkspaceAutomationScope();
    const triggerConfig = {
      mode: "scheduled" as const,
      schedule: {
        cadence: "daily" as const,
        hourUtc: 8,
        timezone: "UTC",
      },
    };

    await db.insert(schema.connectors).values({
      organizationId: scope.organizationId,
      kind: "slack",
      enabled: true,
    });

    const notificationOnlySchedule = await createWorkspaceAutomation({
      organizationId: scope.organizationId,
      authorUserId: scope.userId,
      name: "Notification-only schedule",
      instructions: "Send a daily reminder.",
      triggerConfig,
      toolConfig: {
        slack: {
          enabled: true,
          channelId: "C123",
        },
      },
    });
    expect(notificationOnlySchedule.ok).toBe(false);
    if (notificationOnlySchedule.ok) {
      throw new Error("expected validation error");
    }
    expect(notificationOnlySchedule.error).toMatchObject({
      code: "scheduled_workflow_required",
      message:
        "Scheduled automations require at least one GitHub, GitLab, Contentful, Intercom, Sanity, Webflow, Google Drive, Braze, Customer.io, Queries, Web Search, or Crowdin workflow tool.",
    });

    const scheduledWebSearch = expectOk(
      await createWorkspaceAutomation({
        organizationId: scope.organizationId,
        authorUserId: scope.userId,
        name: "Daily web research",
        instructions: "Search the live web for competitor changes.",
        triggerConfig,
        toolConfig: {
          webSearch: { enabled: true, provider: "auto" },
          slack: {
            enabled: true,
            channelId: "C123",
          },
        },
      }),
    );
    expect(scheduledWebSearch.toolConfig.webSearch).toEqual({
      enabled: true,
      provider: "auto",
    });

    const manualNotification = expectOk(
      await createWorkspaceAutomation({
        organizationId: scope.organizationId,
        authorUserId: scope.userId,
        name: "Manual notification",
        instructions: "Send a reminder manually.",
        toolConfig: {
          slack: {
            enabled: true,
            channelId: "C123",
          },
        },
      }),
    );
    const scheduledUpdate = await updateWorkspaceAutomation({
      automationId: manualNotification.id,
      organizationId: scope.organizationId,
      triggerConfig,
    });
    expect(scheduledUpdate.ok).toBe(false);
    if (scheduledUpdate.ok) {
      throw new Error("expected validation error");
    }
    expect(scheduledUpdate.error).toMatchObject({
      code: "scheduled_workflow_required",
      message:
        "Scheduled automations require at least one GitHub, GitLab, Contentful, Intercom, Sanity, Webflow, Google Drive, Braze, Customer.io, Queries, Web Search, or Crowdin workflow tool.",
    });
  });

  it("rejects scheduled Contentful automations without an entry ID", async () => {
    const scope = await seedWorkspaceAutomationScope();
    const triggerConfig = {
      mode: "scheduled" as const,
      schedule: {
        cadence: "daily" as const,
        hourUtc: 8,
        timezone: "UTC",
      },
    };

    const missingEntryId = await createWorkspaceAutomation({
      organizationId: scope.organizationId,
      authorUserId: scope.userId,
      name: "Scheduled Contentful automation",
      instructions: "Translate the configured entry on a schedule.",
      projectId: scope.projectId,
      triggerConfig,
      toolConfig: {
        contentful: {
          enabled: true,
          connectionId: crypto.randomUUID(),
          sourceLocale: "en",
          targetLocales: ["fr"],
          contentTypeIds: ["article"],
          fieldMode: "auto",
          overwriteDraftLocales: false,
          runQa: true,
          writeDrafts: true,
        },
      },
    });

    expect(missingEntryId.ok).toBe(false);
    if (missingEntryId.ok) {
      throw new Error("expected validation error");
    }
    expect(missingEntryId.error).toMatchObject({
      code: "contentful_entry_id_required",
      message: "Scheduled Contentful automations require an entry ID.",
    });
  });

  it("lists due Contentful automations before applying the row limit", async () => {
    const scope = await seedWorkspaceAutomationScope();
    const triggerConfig = {
      mode: "scheduled" as const,
      schedule: {
        cadence: "daily" as const,
        hourUtc: 8,
        timezone: "UTC",
      },
    };
    const now = new Date("2099-06-15T12:00:00.000Z");

    expectOk(
      await createWorkspaceAutomation({
        organizationId: scope.organizationId,
        authorUserId: scope.userId,
        name: "Due GitHub automation",
        instructions: "Run GitHub automation first.",
        projectId: scope.projectId,
        repositoryTarget: {
          kind: "github",
          githubInstallationRepositoryId: scope.githubInstallationRepositoryId,
        },
        triggerConfig,
        toolConfig: {
          github: {
            enabled: true,
            mode: "sync",
            pushSource: true,
            pullTranslations: false,
            validation: false,
          },
        },
        nextRunAt: new Date("2099-06-15T08:00:00.000Z"),
      }),
    );
    const earlierContentfulAutomation = expectOk(
      await createWorkspaceAutomation({
        organizationId: scope.organizationId,
        authorUserId: scope.userId,
        name: "Earlier due Contentful automation",
        instructions: "Run Contentful automation first.",
        projectId: scope.projectId,
        triggerConfig,
        toolConfig: {
          contentful: {
            enabled: true,
            connectionId: crypto.randomUUID(),
            sourceLocale: "en",
            entryId: "entry-scheduled-1",
            targetLocales: ["fr"],
            contentTypeIds: [],
            fieldMode: "auto",
            overwriteDraftLocales: false,
            runQa: true,
            writeDrafts: true,
          },
        },
        nextRunAt: new Date("2099-06-15T09:00:00.000Z"),
      }),
    );
    const laterContentfulAutomation = expectOk(
      await createWorkspaceAutomation({
        organizationId: scope.organizationId,
        authorUserId: scope.userId,
        name: "Later due Contentful automation",
        instructions: "Run Contentful automation second.",
        projectId: scope.projectId,
        triggerConfig,
        toolConfig: {
          contentful: {
            enabled: true,
            connectionId: crypto.randomUUID(),
            sourceLocale: "en",
            entryId: "entry-scheduled-2",
            targetLocales: ["fr"],
            contentTypeIds: [],
            fieldMode: "auto",
            overwriteDraftLocales: false,
            runQa: true,
            writeDrafts: true,
          },
        },
        nextRunAt: new Date("2099-06-15T10:00:00.000Z"),
      }),
    );

    const dueAutomations = await listDueContentfulWorkspaceAutomations({
      now,
      limit: 1,
      organizationId: scope.organizationId,
    });

    expect(dueAutomations).toHaveLength(1);
    expect(dueAutomations[0]?.id).toBe(earlierContentfulAutomation.id);

    const bothDueAutomations = await listDueContentfulWorkspaceAutomations({
      now,
      limit: 2,
      organizationId: scope.organizationId,
    });

    expect(bothDueAutomations.map((automation) => automation.id)).toEqual([
      earlierContentfulAutomation.id,
      laterContentfulAutomation.id,
    ]);
  });

  it("only versions config-changing automation updates", async () => {
    const scope = await seedWorkspaceAutomationScope();
    const automation = expectOk(
      await createWorkspaceAutomation({
        organizationId: scope.organizationId,
        authorUserId: scope.userId,
        name: "Repository automation",
        instructions: "Run repository automation.",
        projectId: scope.projectId,
        repositoryTarget: {
          kind: "github",
          githubInstallationRepositoryId: scope.githubInstallationRepositoryId,
        },
        triggerConfig: {
          mode: "scheduled",
          schedule: {
            cadence: "daily",
            hourUtc: 12,
            timezone: "UTC",
          },
        },
        toolConfig: {
          github: {
            enabled: true,
            mode: "sync",
            pushSource: true,
            pullTranslations: false,
            validation: true,
          },
        },
        nextRunAt: new Date("2026-06-01T12:00:00.000Z"),
      }),
    );

    const updated = expectOk(
      await updateWorkspaceAutomation({
        automationId: automation.id,
        organizationId: scope.organizationId,
        name: "Updated repository automation",
        nextRunAt: new Date("2026-06-02T12:00:00.000Z"),
      }),
    );
    const configUpdated = expectOk(
      await updateWorkspaceAutomation({
        automationId: automation.id,
        organizationId: scope.organizationId,
        instructions: "Run repository automation with updated guidance.",
      }),
    );
    const paused = expectOk(
      await pauseWorkspaceAutomation({
        automationId: automation.id,
        organizationId: scope.organizationId,
      }),
    );

    expect(updated?.configVersion).toBe(1);
    expect(updated?.name).toBe("Updated repository automation");
    expect(configUpdated?.configVersion).toBe(2);
    expect(configUpdated?.instructions).toBe("Run repository automation with updated guidance.");
    expect(paused?.status).toBe("paused");
    expect(paused?.configVersion).toBe(2);
    expect(paused?.nextRunAt).toBeNull();
  });

  it("keeps one of two edits made at the same time and refuses the other", async () => {
    const scope = await seedWorkspaceAutomationScope();
    const automation = expectOk(
      await createWorkspaceAutomation({
        organizationId: scope.organizationId,
        authorUserId: scope.userId,
        name: "Edited twice",
        instructions: "First version.",
      }),
    );
    const save = (instructions: string) =>
      updateWorkspaceAutomation({
        automationId: automation.id,
        organizationId: scope.organizationId,
        instructions,
        expectedConfigVersion: 1,
      });

    const results = await Promise.all([save("From one person."), save("From another.")]);

    const saved = results.filter((result) => result.ok);
    const refused = results.filter((result) => !result.ok);
    expect(saved).toHaveLength(1);
    expect(refused).toMatchObject([{ error: { code: "version_conflict" } }]);
    const stored = await getWorkspaceAutomationById({
      automationId: automation.id,
      organizationId: scope.organizationId,
    });
    expect(stored).toMatchObject({
      configVersion: 2,
      instructions: expectOk(saved[0]!)?.instructions,
    });
  });

  it("stores attached skills and versions config when they change", async () => {
    const scope = await seedWorkspaceAutomationScope();
    const automation = expectOk(
      await createWorkspaceAutomation({
        organizationId: scope.organizationId,
        authorUserId: scope.userId,
        name: "Research brief",
        instructions: "",
        triggerConfig: { mode: "manual" },
        toolConfig: { webSearch: { enabled: true, provider: "auto" } },
        skillIds: ["research-web", "research-web"],
      }),
    );

    expect(automation.skillIds).toEqual(["research-web"]);
    expect(
      (
        await getWorkspaceAutomationById({
          automationId: automation.id,
          organizationId: scope.organizationId,
        })
      )?.skillIds,
    ).toEqual(["research-web"]);

    const renamed = expectOk(
      await updateWorkspaceAutomation({
        automationId: automation.id,
        organizationId: scope.organizationId,
        name: "Daily research brief",
      }),
    );
    expect(renamed?.skillIds).toEqual(["research-web"]);
    expect(renamed?.configVersion).toBe(1);

    const detached = expectOk(
      await updateWorkspaceAutomation({
        automationId: automation.id,
        organizationId: scope.organizationId,
        skillIds: [],
        instructions: "Research competitors.",
      }),
    );
    expect(detached?.skillIds).toEqual([]);
    expect(detached?.configVersion).toBe(2);
  });

  it("does not let an update leave an automation without instructions or a skill", async () => {
    const scope = await seedWorkspaceAutomationScope();
    const skillOnly = expectOk(
      await createWorkspaceAutomation({
        organizationId: scope.organizationId,
        authorUserId: scope.userId,
        name: "Research brief",
        instructions: "",
        triggerConfig: { mode: "manual" },
        toolConfig: { webSearch: { enabled: true, provider: "auto" } },
        skillIds: ["research-web"],
      }),
    );
    const instructionsOnly = expectOk(
      await createWorkspaceAutomation({
        organizationId: scope.organizationId,
        authorUserId: scope.userId,
        name: "Hand-written",
        instructions: "Summarise the week.",
      }),
    );

    const lastSkillRemoved = await updateWorkspaceAutomation({
      automationId: skillOnly.id,
      organizationId: scope.organizationId,
      skillIds: [],
    });
    const instructionsBlanked = await updateWorkspaceAutomation({
      automationId: instructionsOnly.id,
      organizationId: scope.organizationId,
      instructions: "  ",
    });

    expect(lastSkillRemoved.ok ? null : lastSkillRemoved.error.code).toBe(
      "instructions_or_skill_required",
    );
    expect(instructionsBlanked.ok ? null : instructionsBlanked.error.code).toBe(
      "instructions_or_skill_required",
    );
    expect(
      (
        await getWorkspaceAutomationById({
          automationId: skillOnly.id,
          organizationId: scope.organizationId,
        })
      )?.skillIds,
    ).toEqual(["research-web"]);

    // Changes that touch neither field are not held to the rule.
    const paused = expectOk(
      await updateWorkspaceAutomation({
        automationId: skillOnly.id,
        organizationId: scope.organizationId,
        status: "paused",
      }),
    );
    expect(paused?.status).toBe("paused");
  });

  it("rejects skills that are unknown, do not fit the trigger, or lack their tools", async () => {
    const scope = await seedWorkspaceAutomationScope();
    const base = {
      organizationId: scope.organizationId,
      authorUserId: scope.userId,
      name: "Research brief",
      instructions: "",
      triggerConfig: { mode: "manual" as const },
    };

    const unknown = await createWorkspaceAutomation({
      ...base,
      toolConfig: { webSearch: { enabled: true, provider: "auto" } },
      skillIds: ["not-a-skill"],
    });
    const wrongTrigger = await createWorkspaceAutomation({
      ...base,
      triggerConfig: { mode: "web_chat" },
      toolConfig: { webSearch: { enabled: true, provider: "auto" } },
      skillIds: ["research-web"],
    });
    const missingTool = await createWorkspaceAutomation({
      ...base,
      toolConfig: {},
      skillIds: ["research-web"],
    });

    expect(unknown.ok ? null : unknown.error.code).toBe("skill_not_found");
    expect(wrongTrigger.ok ? null : wrongTrigger.error.code).toBe("skill_trigger_incompatible");
    expect(missingTool.ok ? null : missingTool.error.code).toBe("skill_tools_required");
  });

  it("persists the selected language model without versioning config", async () => {
    const scope = await seedWorkspaceAutomationScope();
    const automation = expectOk(
      await createWorkspaceAutomation({
        organizationId: scope.organizationId,
        authorUserId: scope.userId,
        name: "Model selection",
        instructions: "Use a stronger model.",
        model: "anthropic/claude-opus-5",
      }),
    );

    expect(automation.model).toBe("anthropic/claude-opus-5");

    const updated = expectOk(
      await updateWorkspaceAutomation({
        automationId: automation.id,
        organizationId: scope.organizationId,
        model: "openai/gpt-5.6-sol",
      }),
    );

    expect(updated?.model).toBe("openai/gpt-5.6-sol");
    expect(updated?.configVersion).toBe(1);
  });

  it("reassigns the owner to an active workspace operator without versioning config", async () => {
    const scope = await seedWorkspaceAutomationScope();
    const nextOwnerUserId = await seedWorkspaceMember({
      organizationId: scope.organizationId,
      role: "localization_manager",
      firstName: "Grace",
      lastName: "Hopper",
    });
    const automation = expectOk(
      await createWorkspaceAutomation({
        organizationId: scope.organizationId,
        authorUserId: scope.userId,
        name: "Owned automation",
        instructions: "Keep the same config when the owner changes.",
      }),
    );

    const updated = expectOk(
      await updateWorkspaceAutomation({
        automationId: automation.id,
        organizationId: scope.organizationId,
        authorUserId: nextOwnerUserId,
      }),
    );

    expect(updated?.authorUserId).toBe(nextOwnerUserId);
    expect(updated?.authorName).toBe("Grace Hopper");
    expect(updated?.configVersion).toBe(1);
    expect(updated?.instructions).toBe("Keep the same config when the owner changes.");
  });

  it("rejects owners who are not active workspace operators", async () => {
    const scope = await seedWorkspaceAutomationScope();
    const [developerUserId, invitedUserId, pendingUserId, replacingUserId] = await Promise.all([
      seedWorkspaceMember({
        organizationId: scope.organizationId,
        role: "developer",
      }),
      seedWorkspaceMember({
        organizationId: scope.organizationId,
        role: "admin",
        invited: true,
      }),
      seedWorkspaceMember({
        organizationId: scope.organizationId,
        role: "admin",
        pending: true,
      }),
      seedWorkspaceMember({
        organizationId: scope.organizationId,
        role: "admin",
        replacing: true,
      }),
    ]);
    const automation = expectOk(
      await createWorkspaceAutomation({
        organizationId: scope.organizationId,
        authorUserId: scope.userId,
        name: "Owned automation",
        instructions: "Keep the current owner unless the next person can operate the workspace.",
      }),
    );

    for (const authorUserId of [
      developerUserId,
      invitedUserId,
      pendingUserId,
      replacingUserId,
      crypto.randomUUID(),
    ]) {
      const result = await updateWorkspaceAutomation({
        automationId: automation.id,
        organizationId: scope.organizationId,
        authorUserId,
      });
      expect(result.ok ? null : result.error.code).toBe("author_not_found");
    }

    const unchanged = await getWorkspaceAutomationById({
      automationId: automation.id,
      organizationId: scope.organizationId,
    });
    expect(unchanged?.authorUserId).toBe(scope.userId);
  });

  it("does not pause archived automations", async () => {
    const scope = await seedWorkspaceAutomationScope();
    const archived = expectOk(
      await createWorkspaceAutomation({
        organizationId: scope.organizationId,
        authorUserId: scope.userId,
        status: "archived",
        name: "Archived automation",
        instructions: "Do not run this automation.",
        nextRunAt: new Date("2026-06-01T12:00:00.000Z"),
      }),
    );

    const paused = expectOk(
      await pauseWorkspaceAutomation({
        automationId: archived.id,
        organizationId: scope.organizationId,
      }),
    );

    expect(paused?.status).toBe("archived");
    expect(paused?.nextRunAt).toBe("2026-06-01T12:00:00.000Z");
  });

  it("paginates workspace automation lists with offset", async () => {
    const scope = await seedWorkspaceAutomationScope();
    const automations = (
      await Promise.all(
        [1, 2, 3].map((index) =>
          createWorkspaceAutomation({
            organizationId: scope.organizationId,
            authorUserId: scope.userId,
            name: `Automation ${index}`,
            instructions: `Run automation ${index}.`,
          }),
        ),
      )
    ).map(expectOk);

    for (const [index, automation] of automations.entries()) {
      await db
        .update(schema.workspaceAutomations)
        .set({ createdAt: new Date(`2026-06-0${index + 1}T12:00:00.000Z`) })
        .where(eq(schema.workspaceAutomations.id, automation.id));
    }

    const firstPage = await listWorkspaceAutomations({
      organizationId: scope.organizationId,
      limit: 2,
    });
    const secondPage = await listWorkspaceAutomations({
      organizationId: scope.organizationId,
      limit: 2,
      offset: 2,
    });

    expect(firstPage.map((item) => item.name)).toEqual(["Automation 3", "Automation 2"]);
    expect(secondPage.map((item) => item.name)).toEqual(["Automation 1"]);
  });

  it("lists automations for a single project including legacy tool project ids", async () => {
    const scope = await seedWorkspaceAutomationScope();
    const otherProjectId = `project-${crypto.randomUUID().slice(0, 8)}`;
    await db.insert(schema.projects).values({
      id: otherProjectId,
      organizationId: scope.organizationId,
      createdByUserId: scope.userId,
      name: "Mobile",
    });

    const matching = expectOk(
      await createWorkspaceAutomation({
        organizationId: scope.organizationId,
        authorUserId: scope.userId,
        name: "Matching project automation",
        instructions: "Run for the website project.",
        projectId: scope.projectId,
      }),
    );
    expectOk(
      await createWorkspaceAutomation({
        organizationId: scope.organizationId,
        authorUserId: scope.userId,
        name: "Other project automation",
        instructions: "Run for the mobile project.",
        projectId: otherProjectId,
      }),
    );
    expectOk(
      await createWorkspaceAutomation({
        organizationId: scope.organizationId,
        authorUserId: scope.userId,
        name: "Unscoped automation",
        instructions: "Run without a project.",
      }),
    );

    const [legacy] = await db
      .insert(schema.workspaceAutomations)
      .values({
        organizationId: scope.organizationId,
        authorUserId: scope.userId,
        status: "active",
        name: "Legacy translation project automation",
        instructions: "Run from a legacy tool project id.",
        model: "openai/gpt-6-luna",
        projectId: null,
        triggerConfig: { mode: "manual" },
        repositoryTarget: { kind: "none" },
        toolConfig: {
          translation: { enabled: true, projectId: scope.projectId },
        },
        configVersion: 1,
      })
      .returning();

    const listed = await listWorkspaceAutomations({
      organizationId: scope.organizationId,
      projectId: scope.projectId,
    });

    expect(listed.map((item) => item.name).toSorted()).toEqual([
      "Legacy translation project automation",
      "Matching project automation",
    ]);
    expect(listed.some((item) => item.id === matching.id)).toBe(true);
    expect(listed.some((item) => item.id === legacy?.id)).toBe(true);
  });

  it("falls back to email for author names and omits missing authors", async () => {
    const scope = await seedWorkspaceAutomationScope();
    const emailOnlyUserId = crypto.randomUUID();
    await db.insert(schema.users).values({
      id: emailOnlyUserId,
      workosUserId: `user_${emailOnlyUserId}`,
      email: `${emailOnlyUserId}@example.test`,
    });

    const namedAutomation = expectOk(
      await createWorkspaceAutomation({
        organizationId: scope.organizationId,
        authorUserId: scope.userId,
        name: "Named author automation",
        instructions: "Created by a named user.",
      }),
    );
    const emailAutomation = expectOk(
      await createWorkspaceAutomation({
        organizationId: scope.organizationId,
        authorUserId: emailOnlyUserId,
        name: "Email author automation",
        instructions: "Created by an email-only user.",
      }),
    );
    const anonymousAutomation = expectOk(
      await createWorkspaceAutomation({
        organizationId: scope.organizationId,
        authorUserId: null,
        name: "Anonymous automation",
        instructions: "Created without an author.",
      }),
    );

    const listed = await listWorkspaceAutomations({ organizationId: scope.organizationId });
    const listedById = new Map(listed.map((item) => [item.id, item]));

    expect(listedById.get(namedAutomation.id)?.authorName).toBe("Ada Lovelace");
    expect(listedById.get(emailAutomation.id)?.authorName).toBe(`${emailOnlyUserId}@example.test`);
    expect(listedById.get(anonymousAutomation.id)?.authorName).toBeNull();

    const loadedEmail = await getWorkspaceAutomationById({
      automationId: emailAutomation.id,
      organizationId: scope.organizationId,
    });
    expect(loadedEmail?.authorName).toBe(`${emailOnlyUserId}@example.test`);
  });

  it("attaches the latest agent run when listing automations", async () => {
    const scope = await seedWorkspaceAutomationScope();
    const automation = expectOk(
      await createWorkspaceAutomation({
        organizationId: scope.organizationId,
        authorUserId: scope.userId,
        name: "Daily localisation review",
        instructions: "Review localisation.",
      }),
    );
    const older = await createWorkspaceAutomationRun({
      automationId: automation.id,
      organizationId: scope.organizationId,
      triggerSource: "scheduled",
      status: "succeeded",
      completedAt: new Date("2026-06-01T11:00:00.000Z"),
    });
    const latest = await createWorkspaceAutomationRun({
      automationId: automation.id,
      organizationId: scope.organizationId,
      triggerSource: "scheduled",
      status: "failed",
      error: { message: "Slack channel missing" },
      completedAt: new Date("2026-06-01T12:00:00.000Z"),
    });
    await db
      .update(schema.workspaceAutomationRuns)
      .set({ createdAt: new Date("2026-06-01T11:00:00.000Z") })
      .where(eq(schema.workspaceAutomationRuns.id, older.id));
    await db
      .update(schema.workspaceAutomationRuns)
      .set({ createdAt: new Date("2026-06-01T12:00:00.000Z") })
      .where(eq(schema.workspaceAutomationRuns.id, latest.id));

    const [listed] = await listWorkspaceAutomations({ organizationId: scope.organizationId });
    expect(listed).toMatchObject({
      id: automation.id,
      lastRunStatus: "failed",
      lastRunError: "Slack channel missing",
      lastRunAt: "2026-06-01T12:00:00.000Z",
    });
  });

  it("creates and serializes run history with optional GitHub job links", async () => {
    const scope = await seedWorkspaceAutomationScope();
    const automation = expectOk(
      await createWorkspaceAutomation({
        organizationId: scope.organizationId,
        authorUserId: scope.userId,
        name: "Repository automation",
        instructions: "Run repository automation.",
      }),
    );
    const { job } = await claimGithubRepositoryAutomationJob({
      idempotencyKey: `workspace-automation:${crypto.randomUUID()}`,
      organizationId: scope.organizationId,
      githubInstallationRepositoryId: scope.githubInstallationRepositoryId,
      githubInstallationId: scope.githubInstallationId,
      githubRepositoryId: scope.githubRepositoryId,
      configVersion: 1,
      triggerMode: "scheduled",
      scheduledRunAt: new Date("2026-06-01T12:00:00.000Z"),
    });
    const startedAt = new Date("2026-06-01T12:01:00.000Z");
    const completedAt = new Date("2026-06-01T12:02:00.000Z");

    const run = await createWorkspaceAutomationRun({
      automationId: automation.id,
      organizationId: scope.organizationId,
      triggerSource: "scheduled",
      status: "running",
      inputSnapshot: { commit: "abc123" },
      githubRepositoryAutomationJobId: job.id,
      startedAt,
    });
    const completed = await updateWorkspaceAutomationRun({
      runId: run.id,
      organizationId: scope.organizationId,
      status: "succeeded",
      outputSummary: { changedFiles: 2 },
      completedAt,
    });

    expect(enqueueAutomationRunStartedActivityMock).toHaveBeenCalledTimes(1);
    expect(enqueueAutomationRunStartedActivityMock).toHaveBeenCalledWith({
      actorCredentialId: null,
      actorKind: "system",
      actorUserId: null,
      automationId: automation.id,
      name: "Repository automation",
      organizationId: scope.organizationId,
      runId: run.id,
      triggerSource: "scheduled",
    });

    expect(completed).toMatchObject({
      id: run.id,
      automationId: automation.id,
      organizationId: scope.organizationId,
      triggerSource: "scheduled",
      status: "succeeded",
      inputSnapshot: { commit: "abc123" },
      outputSummary: { changedFiles: 2 },
      error: null,
      githubRepositoryAutomationJobId: job.id,
      startedAt: startedAt.toISOString(),
      completedAt: completedAt.toISOString(),
    });

    const [listedRun] = await listWorkspaceAutomationRuns({
      automationId: automation.id,
      organizationId: scope.organizationId,
    });
    expect(listedRun?.id).toBe(run.id);
  });

  it("records only the first transition of an automation run to running", async () => {
    const scope = await seedWorkspaceAutomationScope();
    const automation = expectOk(
      await createWorkspaceAutomation({
        organizationId: scope.organizationId,
        authorUserId: scope.userId,
        name: "Transition automation",
        instructions: "Run once.",
      }),
    );
    const run = await createWorkspaceAutomationRun({
      automationId: automation.id,
      organizationId: scope.organizationId,
      triggerSource: "manual",
    });

    await updateWorkspaceAutomationRun({
      runId: run.id,
      organizationId: scope.organizationId,
      status: "running",
      startedAt: new Date(),
    });
    await updateWorkspaceAutomationRun({
      runId: run.id,
      organizationId: scope.organizationId,
      status: "running",
      outputSummary: { progress: "started" },
    });

    expect(enqueueAutomationRunStartedActivityMock).toHaveBeenCalledTimes(1);
    expect(enqueueAutomationRunStartedActivityMock).toHaveBeenCalledWith(
      expect.objectContaining({
        automationId: automation.id,
        name: "Transition automation",
        runId: run.id,
        triggerSource: "manual",
      }),
    );
  });

  it("rejects run creation when automation belongs to another organization", async () => {
    const ownerScope = await seedWorkspaceAutomationScope();
    const callerScope = await seedWorkspaceAutomationScope();
    const automation = expectOk(
      await createWorkspaceAutomation({
        organizationId: ownerScope.organizationId,
        authorUserId: ownerScope.userId,
        name: "Owner automation",
        instructions: "Run only for the owning organization.",
      }),
    );

    await expect(
      createWorkspaceAutomationRun({
        automationId: automation.id,
        organizationId: callerScope.organizationId,
        triggerSource: "manual",
      }),
    ).rejects.toThrow("workspace_automation_not_found");
  });

  it("rejects duplicate GitHub job links across automation runs", async () => {
    const scope = await seedWorkspaceAutomationScope();
    const automation = expectOk(
      await createWorkspaceAutomation({
        organizationId: scope.organizationId,
        authorUserId: scope.userId,
        name: "Repository automation",
        instructions: "Run repository automation.",
      }),
    );
    const { job } = await claimGithubRepositoryAutomationJob({
      idempotencyKey: `workspace-automation:${crypto.randomUUID()}`,
      organizationId: scope.organizationId,
      githubInstallationRepositoryId: scope.githubInstallationRepositoryId,
      githubInstallationId: scope.githubInstallationId,
      githubRepositoryId: scope.githubRepositoryId,
      configVersion: 1,
      triggerMode: "scheduled",
      scheduledRunAt: new Date("2026-06-01T12:00:00.000Z"),
    });

    await createWorkspaceAutomationRun({
      automationId: automation.id,
      organizationId: scope.organizationId,
      triggerSource: "scheduled",
      githubRepositoryAutomationJobId: job.id,
    });

    await expect(
      createWorkspaceAutomationRun({
        automationId: automation.id,
        organizationId: scope.organizationId,
        triggerSource: "scheduled",
        githubRepositoryAutomationJobId: job.id,
      }),
    ).rejects.toThrow();
  });

  it("paginates workspace automation runs with offset", async () => {
    const scope = await seedWorkspaceAutomationScope();
    const automation = expectOk(
      await createWorkspaceAutomation({
        organizationId: scope.organizationId,
        authorUserId: scope.userId,
        name: "Repository automation",
        instructions: "Run repository automation.",
      }),
    );
    const runs = await Promise.all(
      [1, 2, 3].map((index) =>
        createWorkspaceAutomationRun({
          automationId: automation.id,
          organizationId: scope.organizationId,
          triggerSource: "manual",
          inputSnapshot: { index },
        }),
      ),
    );

    for (const [index, run] of runs.entries()) {
      await db
        .update(schema.workspaceAutomationRuns)
        .set({ createdAt: new Date(`2026-06-0${index + 1}T12:00:00.000Z`) })
        .where(eq(schema.workspaceAutomationRuns.id, run.id));
    }

    const firstPage = await listWorkspaceAutomationRuns({
      automationId: automation.id,
      organizationId: scope.organizationId,
      limit: 2,
    });
    const secondPage = await listWorkspaceAutomationRuns({
      automationId: automation.id,
      organizationId: scope.organizationId,
      limit: 2,
      offset: 2,
    });

    expect(firstPage.map((item) => item.inputSnapshot)).toEqual([{ index: 3 }, { index: 2 }]);
    expect(secondPage.map((item) => item.inputSnapshot)).toEqual([{ index: 1 }]);
  });

  it("rejects Slack, email, and MCP tools when integrations are missing or disabled", async () => {
    const scope = await seedWorkspaceAutomationScope();
    const base = {
      organizationId: scope.organizationId,
      authorUserId: scope.userId,
      name: "Integration gated automation",
      instructions: "Notify operators.",
      projectId: scope.projectId,
      triggerConfig: { mode: "manual" as const },
      repositoryTarget: { kind: "none" as const },
    };

    const slackMissing = await createWorkspaceAutomation({
      ...base,
      toolConfig: {
        slack: { enabled: true, channelId: "C123" },
      },
    });
    expect(slackMissing.ok).toBe(false);
    if (slackMissing.ok) {
      throw new Error("expected slack validation error");
    }
    expect(slackMissing.error.code).toBe("slack_not_connected");

    await db.insert(schema.connectors).values({
      organizationId: scope.organizationId,
      kind: "email",
      enabled: false,
    });
    pipesMocks.getEmailPipesConnectionStatus.mockResolvedValue(
      ok({
        connected: false,
        needsReauthorization: false,
        apiKeyLast4: null,
      }),
    );
    const emailDisabled = await createWorkspaceAutomation({
      ...base,
      toolConfig: {
        email: {
          enabled: true,
          provider: "resend",
          workosUserId: "user_workos_1",
          from: "notifications@example.test",
          recipients: ["ops@example.test"],
        },
      },
    });
    expect(emailDisabled.ok).toBe(false);
    if (emailDisabled.ok) {
      throw new Error("expected email validation error");
    }
    expect(emailDisabled.error.code).toBe("email_provider_not_connected");

    const mcpMissing = await createWorkspaceAutomation({
      ...base,
      toolConfig: {
        mcp: {
          enabled: true,
          connectionId: "11111111-1111-4111-8111-111111111111",
        },
      },
    });
    expect(mcpMissing.ok).toBe(false);
    if (mcpMissing.ok) {
      throw new Error("expected mcp not-found validation error");
    }
    expect(mcpMissing.error.code).toBe("mcp_connection_not_found");

    const [mcpConnection] = await db
      .insert(schema.mcpServerConnections)
      .values({
        organizationId: scope.organizationId,
        createdByUserId: scope.userId,
        displayName: "Disabled MCP",
        serverUrl: "https://mcp.example.test/mcp",
        transport: "http",
        authKind: "none",
        enabled: false,
        encryptionAlgorithm: "aes-256-gcm",
        ciphertext: "ciphertext",
        iv: "iv",
        authTag: "tag",
        maskedTokenSuffix: "none",
      })
      .returning();
    if (!mcpConnection) {
      throw new Error("failed to seed mcp connection");
    }

    const mcpDisabled = await createWorkspaceAutomation({
      ...base,
      toolConfig: {
        mcp: {
          enabled: true,
          connectionId: mcpConnection.id,
        },
      },
    });
    expect(mcpDisabled.ok).toBe(false);
    if (mcpDisabled.ok) {
      throw new Error("expected mcp disabled validation error");
    }
    expect(mcpDisabled.error.code).toBe("mcp_not_connected");
  });

  it("rejects Semrush and Ahrefs tools when connections are missing, disabled, or unvalidated", async () => {
    const scope = await seedWorkspaceAutomationScope();
    const base = {
      organizationId: scope.organizationId,
      authorUserId: scope.userId,
      name: "SEO gated automation",
      instructions: "Query SEO tools.",
      projectId: scope.projectId,
      triggerConfig: { mode: "manual" as const },
      repositoryTarget: { kind: "none" as const },
    };

    const semrushMissingId = await createWorkspaceAutomation({
      ...base,
      toolConfig: {
        semrush: { enabled: true },
      },
    });
    expect(semrushMissingId.ok).toBe(false);
    if (semrushMissingId.ok) {
      throw new Error("expected semrush connection required error");
    }
    expect(semrushMissingId.error.code).toBe("semrush_connection_required");

    const ahrefsDisconnected = await createWorkspaceAutomation({
      ...base,
      toolConfig: {
        ahrefs: { enabled: true },
      },
    });
    expect(ahrefsDisconnected.ok).toBe(false);
    if (ahrefsDisconnected.ok) {
      throw new Error("expected ahrefs not-connected validation error");
    }
    expect(ahrefsDisconnected.error.code).toBe("ahrefs_not_connected");

    const semrushMissing = await createWorkspaceAutomation({
      ...base,
      toolConfig: {
        semrush: {
          enabled: true,
          connectionId: "11111111-1111-4111-8111-111111111111",
        },
      },
    });
    expect(semrushMissing.ok).toBe(false);
    if (semrushMissing.ok) {
      throw new Error("expected semrush not-found validation error");
    }
    expect(semrushMissing.error.code).toBe("semrush_connection_not_found");

    pipesMocks.getAhrefsPipesConnectionStatus.mockResolvedValue(
      ok({
        connected: false,
        needsReauthorization: true,
        apiKeyLast4: "wxyz",
      }),
    );
    const ahrefsNeedsReauthorization = await createWorkspaceAutomation({
      ...base,
      actorWorkosUserId: "user_workos",
      toolConfig: {
        ahrefs: { enabled: true },
      },
    });
    expect(ahrefsNeedsReauthorization.ok).toBe(false);
    if (ahrefsNeedsReauthorization.ok) {
      throw new Error("expected ahrefs reauthorization validation error");
    }
    expect(ahrefsNeedsReauthorization.error.code).toBe("ahrefs_pipes_needs_reauthorization");

    const semrushUnvalidated = expectOk(
      await createSemrushConnection({
        organizationId: scope.organizationId,
        userId: scope.userId,
        displayName: "Unvalidated Semrush",
        apiKey: "semrush_test_api_key_unvalidated",
        validate: false,
      }),
    );
    const semrushNotValid = await createWorkspaceAutomation({
      ...base,
      toolConfig: {
        semrush: {
          enabled: true,
          connectionId: semrushUnvalidated.id,
        },
      },
    });
    expect(semrushNotValid.ok).toBe(false);
    if (semrushNotValid.ok) {
      throw new Error("expected semrush unvalidated validation error");
    }
    expect(semrushNotValid.error.code).toBe("semrush_not_connected");

    pipesMocks.getAhrefsPipesConnectionStatus.mockResolvedValue(
      ok({
        connected: true,
        needsReauthorization: false,
        apiKeyLast4: "abcd",
      }),
    );
    const ahrefsConnected = expectOk(
      await createWorkspaceAutomation({
        ...base,
        actorWorkosUserId: "user_workos",
        name: "Ahrefs pipes automation",
        toolConfig: {
          ahrefs: { enabled: true },
        },
      }),
    );
    expect(ahrefsConnected.toolConfig.ahrefs).toEqual({
      enabled: true,
      workosUserId: "user_workos",
    });

    pipesMocks.getEmailPipesConnectionStatus.mockResolvedValue(
      ok({
        connected: true,
        needsReauthorization: false,
        apiKeyLast4: "efgh",
      }),
    );
    const emailIgnoresClientWorkosUserId = expectOk(
      await createWorkspaceAutomation({
        ...base,
        authorUserId: scope.userId,
        name: "Email pipes owner from author",
        toolConfig: {
          email: {
            enabled: true,
            provider: "resend",
            workosUserId: "user_victim_pipes_owner",
            from: "notifications@example.test",
            recipients: ["ops@example.test"],
          },
        },
      }),
    );
    expect(emailIgnoresClientWorkosUserId.toolConfig.email).toEqual({
      enabled: true,
      provider: "resend",
      workosUserId: `user_${scope.userId}`,
      from: "notifications@example.test",
      recipients: ["ops@example.test"],
    });

    const updateRejected = await updateWorkspaceAutomation({
      automationId: expectOk(
        await createWorkspaceAutomation({
          ...base,
          name: "Baseline automation",
          toolConfig: {},
        }),
      ).id,
      organizationId: scope.organizationId,
      toolConfig: {
        semrush: {
          enabled: true,
          connectionId: semrushUnvalidated.id,
        },
      },
    });
    expect(updateRejected.ok).toBe(false);
    if (updateRejected.ok) {
      throw new Error("expected update-path semrush validation error");
    }
    expect(updateRejected.error.code).toBe("semrush_not_connected");
  });

  it("saves a GitLab automation without a personal sign-in when the workspace has a server", async () => {
    const scope = await seedWorkspaceAutomationScope();
    await db.insert(schema.gitlabConnections).values({
      organizationId: scope.organizationId,
      serverUrl: "https://git.acme.example",
      connectedUsername: "translations-bot",
      encryptionAlgorithm: "aes-256-gcm",
      ciphertext: "unused",
      iv: "unused",
      authTag: "unused",
      maskedTokenSuffix: "••••abcd",
    });

    const created = expectOk(
      await createWorkspaceAutomation({
        organizationId: scope.organizationId,
        authorUserId: scope.userId,
        name: "GitLab automation",
        instructions: "Review localisation impact.",
        triggerConfig: { mode: "manual" as const },
        repositoryTarget: { kind: "gitlab", gitlabPathWithNamespace: "acme/web" },
        toolConfig: { gitlab: { enabled: true } },
      }),
    );

    expect(created.toolConfig.gitlab?.enabled).toBe(true);
    expect(pipesMocks.getGitLabPipesConnectionStatus).not.toHaveBeenCalled();
  });

  it("creates Bitbucket automations on the workspace's connection and keeps other providers out", async () => {
    const scope = await seedWorkspaceAutomationScope();
    const base = {
      organizationId: scope.organizationId,
      authorUserId: scope.userId,
      name: "Bitbucket automation",
      instructions: "Review localisation impact.",
      triggerConfig: { mode: "manual" as const },
    };
    const target = { kind: "bitbucket" as const, bitbucketRepositoryFullName: "acme/web" };

    pipesMocks.resolveBitbucketCredentialOwner.mockResolvedValue(null);
    const disconnected = await createWorkspaceAutomation({
      ...base,
      repositoryTarget: target,
      toolConfig: { bitbucket: { enabled: true } },
    });
    expect(!disconnected.ok && disconnected.error.code).toBe("bitbucket_not_connected");

    pipesMocks.resolveBitbucketCredentialOwner.mockResolvedValue("bitbucket-connection:user_admin");
    const created = expectOk(
      await createWorkspaceAutomation({
        ...base,
        repositoryTarget: target,
        toolConfig: { bitbucket: { enabled: true } },
      }),
    );
    expect(created.toolConfig.bitbucket).toEqual({ enabled: true });
    expect(created.repositoryTarget).toEqual(target);

    const noTarget = await createWorkspaceAutomation({
      ...base,
      toolConfig: { bitbucket: { enabled: true } },
    });
    expect(!noTarget.ok && noTarget.error.code).toBe("bitbucket_repository_target_required");

    const withGitlab = await createWorkspaceAutomation({
      ...base,
      repositoryTarget: target,
      toolConfig: { bitbucket: { enabled: true }, gitlab: { enabled: true } },
    });
    expect(!withGitlab.ok && withGitlab.error.code).toBe("bitbucket_repository_exclusive");

    const githubTrigger = await createWorkspaceAutomation({
      ...base,
      triggerConfig: { mode: "github", branches: ["main"], events: ["push"] },
      repositoryTarget: target,
      toolConfig: { bitbucket: { enabled: true } },
    });
    expect(!githubTrigger.ok && githubTrigger.error.code).toBe("bitbucket_agent_trigger_required");
  });

  it("creates GitLab.com automations and keeps GitHub exclusive", async () => {
    const scope = await seedWorkspaceAutomationScope();
    const base = {
      organizationId: scope.organizationId,
      authorUserId: scope.userId,
      name: "GitLab automation",
      instructions: "Review localisation impact.",
      triggerConfig: { mode: "manual" as const },
    };

    const disconnected = await createWorkspaceAutomation({
      ...base,
      actorWorkosUserId: "user_workos",
      repositoryTarget: {
        kind: "gitlab",
        gitlabPathWithNamespace: "acme/web",
      },
      toolConfig: {
        gitlab: { enabled: true },
      },
    });
    expect(disconnected.ok).toBe(false);
    if (disconnected.ok) {
      throw new Error("expected gitlab not-connected validation error");
    }
    expect(disconnected.error.code).toBe("gitlab_not_connected");

    pipesMocks.getGitLabPipesConnectionStatus.mockResolvedValue(
      ok({
        connected: true,
        needsReauthorization: false,
        apiKeyLast4: null,
      }),
    );
    const gitlabCom = expectOk(
      await createWorkspaceAutomation({
        ...base,
        actorWorkosUserId: "user_workos",
        repositoryTarget: {
          kind: "gitlab",
          gitlabPathWithNamespace: "acme/web",
        },
        toolConfig: {
          gitlab: { enabled: true },
        },
      }),
    );
    expect(gitlabCom.toolConfig.gitlab).toEqual({
      enabled: true,
      workosUserId: "user_workos",
    });
    expect(gitlabCom.repositoryTarget).toEqual({
      kind: "gitlab",
      gitlabPathWithNamespace: "acme/web",
    });

    const exclusive = await createWorkspaceAutomation({
      ...base,
      actorWorkosUserId: "user_workos",
      repositoryTarget: {
        kind: "github",
        githubInstallationRepositoryId: scope.githubInstallationRepositoryId,
      },
      toolConfig: {
        github: {
          enabled: true,
          mode: "agent",
          pushSource: false,
          pullTranslations: false,
          validation: false,
        },
        gitlab: { enabled: true },
      },
    });
    expect(exclusive.ok).toBe(false);
    if (exclusive.ok) {
      throw new Error("expected gitlab github exclusive error");
    }
    expect(exclusive.error.code).toBe("gitlab_github_exclusive");

    const githubTrigger = await createWorkspaceAutomation({
      ...base,
      actorWorkosUserId: "user_workos",
      triggerConfig: {
        mode: "github",
        branches: ["main"],
        events: ["push"],
      },
      repositoryTarget: {
        kind: "gitlab",
        gitlabPathWithNamespace: "acme/web",
      },
      toolConfig: {
        gitlab: { enabled: true },
      },
    });
    expect(githubTrigger.ok).toBe(false);
    if (githubTrigger.ok) {
      throw new Error("expected gitlab agent trigger error");
    }
    expect(githubTrigger.error.code).toBe("gitlab_agent_trigger_required");

    const scheduled = expectOk(
      await createWorkspaceAutomation({
        ...base,
        name: "Scheduled GitLab review",
        actorWorkosUserId: "user_workos",
        triggerConfig: {
          mode: "scheduled",
          schedule: { cadence: "daily", hourUtc: 9, timezone: "UTC" },
        },
        repositoryTarget: {
          kind: "gitlab",
          gitlabPathWithNamespace: "acme/platform",
        },
        toolConfig: {
          gitlab: { enabled: true },
        },
      }),
    );
    expect(scheduled.toolConfig.gitlab).toEqual({
      enabled: true,
      workosUserId: "user_workos",
    });
  });

  it("rejects Crowdin tools without a linked project or Crowdin connection", async () => {
    const scope = await seedWorkspaceAutomationScope();
    const base = {
      organizationId: scope.organizationId,
      authorUserId: scope.userId,
      name: "Crowdin review automation",
      instructions: "Review strings against Crowdin.",
      triggerConfig: { mode: "manual" as const },
      repositoryTarget: { kind: "none" as const },
    };

    const missingProject = await createWorkspaceAutomation({
      ...base,
      toolConfig: {
        crowdin: { enabled: true },
      },
    });
    expect(missingProject.ok).toBe(false);
    if (missingProject.ok) {
      throw new Error("expected crowdin project required error");
    }
    expect(missingProject.error.code).toBe("crowdin_project_required");

    const notLinked = await createWorkspaceAutomation({
      ...base,
      toolConfig: {
        crowdin: { enabled: true, projectId: scope.projectId },
      },
    });
    expect(notLinked.ok).toBe(false);
    if (notLinked.ok) {
      throw new Error("expected crowdin project not linked error");
    }
    expect(notLinked.error.code).toBe("crowdin_project_not_linked");

    const encodedWithoutCredential = await createWorkspaceAutomation({
      ...base,
      toolConfig: {
        crowdin: { enabled: true, projectId: "ext:crowdin:42" },
      },
    });
    expect(encodedWithoutCredential.ok).toBe(false);
    if (encodedWithoutCredential.ok) {
      throw new Error("expected crowdin not connected error");
    }
    expect(encodedWithoutCredential.error.code).toBe("crowdin_not_connected");

    const encrypted = unwrapProviderCredentialCrypto(encryptProviderCredential("crowdin-token"));
    await db.insert(schema.organizationExternalTmsProviderCredentials).values({
      organizationId: scope.organizationId,
      providerKind: "crowdin",
      displayName: "Crowdin",
      authMode: "api_token",
      encryptionAlgorithm: encrypted.algorithm,
      ciphertext: encrypted.ciphertext,
      iv: encrypted.iv,
      authTag: encrypted.authTag,
      keyVersion: encrypted.keyVersion,
      maskedSecretSuffix: "••••ken",
      validationStatus: "valid",
      createdByUserId: scope.userId,
      updatedByUserId: scope.userId,
    });

    const created = expectOk(
      await createWorkspaceAutomation({
        ...base,
        toolConfig: {
          crowdin: {
            enabled: true,
            projectId: encodeProviderProjectId({
              providerKind: "crowdin",
              externalProjectId: "42",
            }),
          },
        },
      }),
    );
    expect(created.toolConfig.crowdin).toEqual({
      enabled: true,
      projectId: "ext:crowdin:42",
    });
  });

  it("allows scheduled automations that only enable Crowdin review", async () => {
    const scope = await seedWorkspaceAutomationScope();
    const encrypted = unwrapProviderCredentialCrypto(encryptProviderCredential("crowdin-token"));
    await db.insert(schema.organizationExternalTmsProviderCredentials).values({
      organizationId: scope.organizationId,
      providerKind: "crowdin",
      displayName: "Crowdin",
      authMode: "api_token",
      encryptionAlgorithm: encrypted.algorithm,
      ciphertext: encrypted.ciphertext,
      iv: encrypted.iv,
      authTag: encrypted.authTag,
      keyVersion: encrypted.keyVersion,
      maskedSecretSuffix: "••••ken",
      validationStatus: "valid",
      createdByUserId: scope.userId,
      updatedByUserId: scope.userId,
    });

    const created = expectOk(
      await createWorkspaceAutomation({
        organizationId: scope.organizationId,
        authorUserId: scope.userId,
        name: "Daily Crowdin review",
        instructions: "Review strings against Crowdin.",
        triggerConfig: {
          mode: "scheduled",
          schedule: {
            cadence: "daily",
            hourUtc: 8,
            timezone: "UTC",
          },
        },
        toolConfig: {
          crowdin: {
            enabled: true,
            projectId: "ext:crowdin:42",
          },
        },
      }),
    );
    expect(created.toolConfig.crowdin?.enabled).toBe(true);
    expect(created.nextRunAt).not.toBeNull();
  });

  it("computes nextRunAt for GitHub agent schedules and lists due automations without a repository join", async () => {
    const scope = await seedWorkspaceAutomationScope();
    const dueAt = new Date("2026-06-01T01:00:00.000Z");

    const githubAgent = expectOk(
      await createWorkspaceAutomation({
        organizationId: scope.organizationId,
        authorUserId: scope.userId,
        name: "Nightly GitHub agent",
        instructions: "Review localisation changes.",
        repositoryTarget: {
          kind: "github",
          githubInstallationRepositoryId: scope.githubInstallationRepositoryId,
        },
        triggerConfig: {
          mode: "scheduled",
          schedule: {
            cadence: "daily",
            hourUtc: 1,
            timezone: "UTC",
          },
        },
        toolConfig: {
          github: {
            enabled: true,
            mode: "agent",
            pushSource: false,
            pullTranslations: false,
            validation: false,
          },
        },
      }),
    );
    expect(githubAgent.nextRunAt).not.toBeNull();

    const webSearch = expectOk(
      await createWorkspaceAutomation({
        organizationId: scope.organizationId,
        authorUserId: scope.userId,
        name: "Nightly web search",
        instructions: "Search the live web.",
        triggerConfig: {
          mode: "scheduled",
          schedule: {
            cadence: "daily",
            hourUtc: 1,
            timezone: "UTC",
          },
        },
        toolConfig: {
          webSearch: { enabled: true, provider: "auto" },
        },
        nextRunAt: dueAt,
      }),
    );

    await db
      .update(schema.workspaceAutomations)
      .set({ nextRunAt: dueAt })
      .where(eq(schema.workspaceAutomations.id, githubAgent.id));

    const due = await listDueWorkspaceAutomations({
      now: new Date("2026-06-01T01:05:00.000Z"),
      organizationId: scope.organizationId,
    });

    expect(due.map((automation) => automation.id).sort()).toEqual(
      [githubAgent.id, webSearch.id].sort(),
    );
  });

  it("hoists legacy nested project IDs from tool config", () => {
    expect(
      hoistLegacyWorkspaceAutomationProjectId({
        github: { projectId: " github-project " },
      }),
    ).toBe("github-project");
    expect(
      hoistLegacyWorkspaceAutomationProjectId({
        contentful: { projectId: "shared-project" },
        translation: { projectId: "shared-project" },
        github: { projectId: "shared-project" },
      }),
    ).toBe("shared-project");
    // Fail closed: do not prefer Contentful/translation when legacy IDs disagree.
    expect(
      hoistLegacyWorkspaceAutomationProjectId({
        contentful: { projectId: "contentful-project" },
        translation: { projectId: "translation-project" },
        github: { projectId: "github-project" },
      }),
    ).toBeNull();
    expect(
      hoistLegacyWorkspaceAutomationProjectId({
        translation: { projectId: "translation-project" },
        github: { projectId: "github-project" },
      }),
    ).toBeNull();
    expect(hoistLegacyWorkspaceAutomationProjectId({ github: { projectId: "   " } })).toBeNull();
    expect(hoistLegacyWorkspaceAutomationProjectId({})).toBeNull();
  });
});
