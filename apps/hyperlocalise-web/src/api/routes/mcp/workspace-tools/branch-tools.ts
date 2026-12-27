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

import type { ProjectBranchRecord } from "@/lib/go-svc/go-svc-project-branch-api";

import { resolveProject } from "./workspace-resolvers";
import { projectField } from "./workspace-tool-fields";
import {
  CHANGE_ONCE_TOOL,
  CHANGE_TOOL,
  CREATE_TOOL,
  nothingToChange,
  READ_TOOL,
  registerWorkspaceTool,
  WorkspaceToolError,
  type WorkspaceToolContext,
  type WorkspaceToolRegistry,
} from "./workspace-tool";

/** The MCP route is stopped after five minutes, so longer work is answered before that. */
const BRANCH_WAIT_MS = 240_000;

const branchField = z.string().trim().min(1).max(128).describe("The branch name.");
const titleField = z.string().trim().max(256).nullable().optional();

function branchOf(branch: ProjectBranchRecord) {
  return {
    id: branch.id,
    name: branch.name,
    title: branch.title,
    isDefault: branch.isDefault,
    isProtected: branch.isProtected,
    status: branch.status,
    baseBranchId: branch.baseBranchId,
    fileCount: branch.fileCount,
    keyCount: branch.keyCount,
    lastSyncedAt: branch.lastSyncedAt,
    mergedAt: branch.mergedAt,
  };
}

/**
 * Waits for work on a branch that can take minutes, and returns the branch it ended with. `running`
 * is what the caller is told when the work takes longer than this tool can wait.
 */
async function waitForBranch(
  { client, org, signal }: WorkspaceToolContext,
  projectId: string,
  start: (signal: AbortSignal) => Promise<{ branch: { id: string; name: string } }>,
  running: { code: string; message: string },
) {
  const limit = AbortSignal.timeout(BRANCH_WAIT_MS);
  const { branch: done } = await start(AbortSignal.any([signal, limit])).catch((error: unknown) => {
    if (!limit.aborted) throw error;
    throw new WorkspaceToolError(running.code, running.message);
  });
  // The operation's result holds only the branch's ID and name. The work is done, so a list that
  // fails must not make it look as if it did not work.
  const branches = await client.projectBranch.list(org, projectId, { signal }).then(
    (answer) => answer.branches,
    () => [],
  );
  const branch = branches.find((candidate) => candidate.id === done.id);
  return { branch: branch ? branchOf(branch) : { id: done.id, name: done.name } };
}

export function registerBranchMcpTools(registry: WorkspaceToolRegistry) {
  registerWorkspaceTool(
    registry,
    "branches",
    {
      title: "List project branches",
      description:
        "List a native project's version branches: name, title, default, protected, merged, and file and key counts. `canManage` says whether this member can create, protect, sync, merge or delete branches.",
      annotations: READ_TOOL,
      input: z.object({ project: projectField }),
    },
    async ({ project }, context) => {
      const { client, org, signal } = context;
      const { id } = await resolveProject(context, project);
      const { branches, canManage } = await client.projectBranch.list(org, id, { signal });
      return { branches: branches.map(branchOf), canManage };
    },
  );

  registerWorkspaceTool(
    registry,
    "create_branch",
    {
      title: "Create a project branch",
      description:
        "Create a native project branch, copying files and strings from another active branch. A large branch can take minutes. Confirm the name with the user first.",
      annotations: CREATE_TOOL,
      input: z.object({
        project: projectField,
        name: branchField,
        title: titleField.describe("A display title, or null."),
        baseBranchName: branchField
          .optional()
          .describe("The active branch to copy from; the default branch when omitted."),
      }),
    },
    async ({ project, name, title, baseBranchName }, context) => {
      const { client, org } = context;
      const { id } = await resolveProject(context, project);
      return waitForBranch(
        context,
        id,
        (signal) =>
          client.projectBranch.createAndWait(
            org,
            id,
            { name, baseBranchName, ...(title === undefined ? {} : { title: title || null }) },
            { signal },
          ),
        {
          code: "branch_create_running",
          message:
            "Creating the branch takes longer than four minutes and may still be running. Do not start it again yet. Call branches later: the branch is in the list when it is ready.",
        },
      );
    },
  );

  registerWorkspaceTool(
    registry,
    "update_branch",
    {
      title: "Update a project branch",
      description:
        "Change a native branch's title or protection. A protected branch refuses uploads and editor writes. Confirm with the user first.",
      annotations: CHANGE_TOOL,
      input: z.object({
        project: projectField,
        branch: branchField,
        title: titleField.describe("The new title, or null to clear it."),
        isProtected: z.boolean().optional().describe("True protects the branch against writes."),
      }),
    },
    async ({ project, branch: name, title, isProtected }, context) => {
      if (title === undefined && isProtected === undefined) throw nothingToChange();
      const { client, org, signal } = context;
      const { id } = await resolveProject(context, project);
      const { branch } = await client.projectBranch.update(
        org,
        id,
        name,
        { isProtected, ...(title === undefined ? {} : { title: title || null }) },
        { signal },
      );
      return { branch: branchOf(branch) };
    },
  );

  registerWorkspaceTool(
    registry,
    "sync_branch",
    {
      title: "Sync a project branch",
      description:
        "Bring what the parent changed since the last sync into this native branch: new strings, and source text and translations the branch did not change. Strings removed on the branch stay removed. A large branch can take minutes. Confirm with the user first.",
      annotations: CHANGE_TOOL,
      input: z.object({
        project: projectField,
        branch: branchField.describe("The branch to update from its parent."),
        strategy: z
          .enum(["use_base", "use_branch"])
          .optional()
          .describe(
            "What to keep where both sides changed the same text: use_base (the default) keeps this branch's, use_branch takes the parent's.",
          ),
      }),
    },
    async ({ project, branch: name, strategy }, context) => {
      const { client, org } = context;
      const { id } = await resolveProject(context, project);
      return waitForBranch(
        context,
        id,
        (signal) =>
          client.projectBranch.syncAndWait(
            org,
            id,
            name,
            { strategy: strategy ?? "use_base" },
            { signal },
          ),
        {
          code: "branch_sync_running",
          message:
            "The sync takes longer than four minutes and may still be running. Do not start it again yet. Call branches later: the branch's lastSyncedAt changes when the sync has ended.",
        },
      );
    },
  );

  registerWorkspaceTool(
    registry,
    "branch_changes",
    {
      title: "Preview a branch merge",
      description:
        "Count the strings a merge of this native branch would add, change, or conflict on its parent, and those the branch removed. A string conflicts when both sides changed its source text or the same translation. Nothing is written.",
      annotations: READ_TOOL,
      input: z.object({ project: projectField, branch: branchField }),
    },
    async ({ project, branch }, context) => {
      const { client, org, signal } = context;
      const { id } = await resolveProject(context, project);
      const { changes } = await client.projectBranch.previewMerge(org, id, branch, {}, { signal });
      const count = (kind: (typeof changes)[number]["kind"]) =>
        changes.filter((change) => change.kind === kind).length;
      return {
        added: count("added"),
        changed: count("changed"),
        conflicted: count("conflicted"),
        removed: count("removed"),
      };
    },
  );

  registerWorkspaceTool(
    registry,
    "merge_branch",
    {
      title: "Merge a project branch",
      description:
        "Merge a native branch into its parent, then remove the branch's files. Only what changed on the branch is written; strings removed on it stay on the parent. A large branch can take minutes. Run branch_changes first, and confirm with the user. This cannot be undone.",
      annotations: CHANGE_ONCE_TOOL,
      input: z.object({
        project: projectField,
        branch: branchField.describe("The branch to merge."),
        strategy: z
          .enum(["use_base", "use_branch"])
          .describe(
            "Where both sides changed the same text: use_base keeps the parent's, use_branch keeps this branch's.",
          ),
      }),
    },
    async ({ project, branch: name, strategy }, context) => {
      const { client, org } = context;
      const { id } = await resolveProject(context, project);
      return waitForBranch(
        context,
        id,
        (signal) => client.projectBranch.mergeAndWait(org, id, name, { strategy }, { signal }),
        {
          code: "branch_merge_running",
          message:
            "The merge takes longer than four minutes and may still be running. Do not start it again yet. Call branches later: the branch's status is merged when the merge has ended.",
        },
      );
    },
  );

  registerWorkspaceTool(
    registry,
    "delete_branch",
    {
      title: "Delete a project branch",
      description:
        "Delete an active native branch that is not the default and has no child branches. Its unmerged work is lost. Confirm with the user first.",
      annotations: CHANGE_TOOL,
      input: z.object({ project: projectField, branch: branchField }),
    },
    async ({ project, branch }, context) => {
      const { client, org, signal } = context;
      const { id } = await resolveProject(context, project);
      await client.projectBranch.delete(org, id, branch, { signal });
      return { deleted: true, name: branch };
    },
  );
}
