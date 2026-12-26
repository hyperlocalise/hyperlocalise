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
import {
  branchMatchesAutomationPatterns,
  type GithubRepositoryAutomationSettings,
} from "@/lib/agents/github/github-repository-automation-settings";

import {
  isContentSyncAutomation,
  workspaceAutomationGithubEventsInclude,
  type WorkspaceAutomationRecord,
  type WorkspaceAutomationToolConfig,
  type WorkspaceAutomationTriggerConfig,
} from "./workspace-automation-types";

export function resolveWorkspaceAutomationGithubMode(
  toolConfig: WorkspaceAutomationToolConfig,
): "agent" | "sync" | null {
  const github = toolConfig.github;
  if (!github?.enabled) {
    return null;
  }

  return github.mode ?? "sync";
}

export function hasWorkspaceAutomationGithubAgentTool(
  toolConfig: WorkspaceAutomationToolConfig,
): boolean {
  return resolveWorkspaceAutomationGithubMode(toolConfig) === "agent";
}

export function hasWorkspaceAutomationGithubWorkflow(
  toolConfig: WorkspaceAutomationToolConfig,
): boolean {
  const github = toolConfig.github;
  if (!github?.enabled || resolveWorkspaceAutomationGithubMode(toolConfig) !== "sync") {
    return false;
  }

  return Boolean(github.pushSource || github.pullTranslations || github.validation);
}

export function hasWorkspaceAutomationGithubTool(
  toolConfig: WorkspaceAutomationToolConfig,
): boolean {
  return (
    hasWorkspaceAutomationGithubAgentTool(toolConfig) ||
    hasWorkspaceAutomationGithubWorkflow(toolConfig)
  );
}

export function hasWorkspaceAutomationGithubCommentTool(
  toolConfig: WorkspaceAutomationToolConfig,
): boolean {
  return Boolean(toolConfig.githubComment?.enabled);
}

function workspaceAutomationHasGithubDispatchTools(automation: WorkspaceAutomationRecord): boolean {
  if (isContentSyncAutomation(automation) && automation.syncConfig?.provider === "github") {
    return true;
  }
  return (
    hasWorkspaceAutomationGithubWorkflow(automation.toolConfig) ||
    hasWorkspaceAutomationGithubAgentTool(automation.toolConfig) ||
    hasWorkspaceAutomationGithubCommentTool(automation.toolConfig)
  );
}

export function workspaceAutomationShouldDispatchOnGithubPush(
  automation: WorkspaceAutomationRecord,
  branch: string,
  options: { defaultBranch?: string } = {},
): boolean {
  if (automation.repositoryTarget.kind !== "github") {
    return false;
  }

  if (isContentSyncAutomation(automation) && automation.syncConfig?.provider === "github") {
    // A sync reads one branch, its own or the default one, and its pull request targets that
    // branch: a push anywhere else has nothing for it.
    const syncBranch = automation.syncConfig.branch?.trim() || options.defaultBranch;
    if (syncBranch && branch !== syncBranch) {
      return false;
    }
  }

  if (!workspaceAutomationGithubEventsInclude(automation.triggerConfig.events, "push")) {
    return false;
  }

  if (!workspaceAutomationMatchesPushBranch(automation, branch)) {
    return false;
  }

  return workspaceAutomationHasGithubDispatchTools(automation);
}

export function workspaceAutomationShouldDispatchOnGithubPullRequest(
  automation: WorkspaceAutomationRecord,
  baseBranch: string,
): boolean {
  if (automation.repositoryTarget.kind !== "github") {
    return false;
  }

  if (!workspaceAutomationGithubEventsInclude(automation.triggerConfig.events, "pull_request")) {
    return false;
  }

  if (!workspaceAutomationMatchesPushBranch(automation, baseBranch)) {
    return false;
  }

  return workspaceAutomationHasGithubDispatchTools(automation);
}

export function workspaceAutomationToGithubSettings(
  automation: WorkspaceAutomationRecord,
): GithubRepositoryAutomationSettings | null {
  const github = automation.toolConfig.github;
  const projectId = automation.projectId?.trim() || null;
  if (!hasWorkspaceAutomationGithubWorkflow(automation.toolConfig) || !github || !projectId) {
    return null;
  }

  const trigger = resolveGithubTriggerFromWorkspaceTrigger(automation.triggerConfig);
  if (!trigger) {
    return null;
  }

  return {
    workflows: {
      pushSource: {
        enabled: github.pushSource,
        projectId,
      },
      pullTranslations: {
        enabled: github.pullTranslations,
        projectId,
      },
      validation: {
        enabled: github.validation,
        blockOnFailure: true,
      },
    },
    trigger,
    statusCheck: {
      enabled: false,
      mode: "blocking",
    },
  };
}

function resolveGithubTriggerFromWorkspaceTrigger(
  triggerConfig: WorkspaceAutomationTriggerConfig,
): GithubRepositoryAutomationSettings["trigger"] {
  if (triggerConfig.mode === "manual") {
    return {
      mode: "scheduled",
      cadence: "daily",
      hourUtc: 0,
      timezone: "UTC",
    };
  }

  if (triggerConfig.mode === "scheduled" && triggerConfig.schedule) {
    return {
      mode: "scheduled",
      cadence: triggerConfig.schedule.cadence,
      hourUtc: triggerConfig.schedule.hourUtc ?? 0,
      dayOfWeek: triggerConfig.schedule.dayOfWeek,
      timezone: triggerConfig.schedule.timezone,
    };
  }

  if (
    triggerConfig.mode === "github" &&
    triggerConfig.branches &&
    triggerConfig.branches.length > 0
  ) {
    return {
      mode: "push",
      branches: triggerConfig.branches,
    };
  }

  return null;
}

export function workspaceAutomationMatchesPushBranch(
  automation: WorkspaceAutomationRecord,
  branch: string,
): boolean {
  if (automation.triggerConfig.mode !== "github") {
    return false;
  }

  const branches = automation.triggerConfig.branches ?? [];
  return branchMatchesAutomationPatterns(branch, branches);
}
