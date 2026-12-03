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
import { createHash, randomUUID } from "node:crypto";

import { and, eq, inArray } from "drizzle-orm";

import {
  buildRepositoryGitHubContextInstructions,
  resolveWebProjectRepositoryGitHubContext,
  type RepositoryGitHubContextResolution,
} from "@/lib/agents/repository-context";
import { runSubagent } from "@/lib/agent-runtime/subagents/run-subagent";
import {
  reserveAgentRuntimeUsage,
  trackSucceededAgentRuntimeUsage,
} from "@/lib/billing/agent-runtime-usage";
import {
  createRepositorySandbox,
  stopRepositorySandbox,
} from "@/lib/agent-runtime/workspaces/repository-sandbox";
import { ensureAgentSession } from "@/lib/tools/types";
import type { ToolContext } from "@/lib/tools/types";
import { buildFindContextSkillInstructions } from "@/lib/agent-runtime/skills/find-context-instructions";
import { db, schema } from "@/lib/database/client";
import type { OrganizationMembershipRole } from "@/lib/database/types";
import { serializeErrorForLog, type Logger } from "@/lib/log";
import { DEFAULT_PROJECT_BRANCH_NAME } from "@/lib/projects/branches/project-branch-name";
import { ProjectServiceBase } from "@/lib/projects/project-service-base";
import { err, isErr, ok, type Result } from "@/lib/primitives/result/results";

export type ProjectFileStringRepositoryContextRecord = {
  stringKey: string;
  repositoryFullName: string;
  sourceTextHash: string;
  summary: string;
  updatedAt: Date;
};

export type ProjectFileStringContextStatus = "found" | "not_found";

type ResolvedRepositoryGitHubContext = Extract<
  Extract<RepositoryGitHubContextResolution, { status: "resolved" }>["context"],
  { resolved: true }
>;

export type StringContextBatchItem = {
  stringKey: string;
  sourceText: string;
  /** The note already on the string (from the file or a person), passed to the agent as a hint. */
  contextNote: string | null;
};

export type StringContextBatchResult = {
  repositoryFullName: string;
  found: string[];
  notFound: string[];
};

/** Longest summary the table accepts (`summary_length_check`). */
const MAX_SUMMARY_LENGTH = 16_384;

export type ProjectFileStringContextError =
  | { code: "repository_not_enabled"; message: string }
  | { code: "repository_context_ambiguous"; message: string }
  | { code: "repository_access_failed"; message: string }
  | { code: "agent_failed"; message: string };

/** Identifies a string across a project's branches and files in `listCachedForStrings` results. */
export function stringContextKey(
  branchName: string,
  sourcePath: string,
  stringKey: string,
): string {
  return `${branchName}\0${sourcePath}\0${stringKey}`;
}

/** Tool-context user id for lookups an automation runs, which have no signed-in member. */
const AUTOMATION_LOCAL_USER_ID = "visual_workflow";

/**
 * Lists the strings of a batch and the answer format `parseBatchFindContextAnswer` reads. Strings
 * are numbered so keys with quotes or markup cannot break the format.
 */
export function buildBatchFindContextRequest(items: StringContextBatchItem[]): string {
  const lines = items.map(
    (item, index) =>
      `[${index}] ${JSON.stringify({
        key: item.stringKey,
        sourceText: item.sourceText,
        ...(item.contextNote?.trim() ? { note: item.contextNote.trim() } : {}),
      })}`,
  );
  return [
    "Find context request (batch):",
    `Find context for each of these ${items.length} strings. Follow the "Specific string or key" search procedure and output contract for each one, reusing file reads across strings of the same feature.`,
    ...lines,
    "",
    "Answer with one block per string, in the order above, and nothing outside the blocks:",
    '<string-context id="0">',
    "**What it is:** ...",
    "**Where/how it shows:** ...",
    "**Translation guidance:** ...",
    "</string-context>",
    'When the repository has no evidence for a string after searching, answer <string-context id="N" status="not_found">One sentence on what you searched.</string-context> instead of guessing.',
  ].join("\n");
}

export function parseBatchFindContextAnswer(
  text: string,
  itemCount: number,
): Map<number, { status: ProjectFileStringContextStatus; summary: string }> {
  const answers = new Map<number, { status: ProjectFileStringContextStatus; summary: string }>();
  const pattern =
    /<string-context\s+id="(\d+)"(?:\s+status="(found|not_found)")?\s*>([\s\S]*?)<\/string-context>/g;
  for (const match of text.matchAll(pattern)) {
    const index = Number(match[1]);
    if (!Number.isInteger(index) || index < 0 || index >= itemCount || answers.has(index)) {
      continue;
    }
    answers.set(index, {
      status: match[2] === "not_found" ? "not_found" : "found",
      summary: (match[3] ?? "").trim(),
    });
  }
  return answers;
}

export class ProjectStringContextService extends ProjectServiceBase {
  constructor(database: typeof db = db) {
    super(database, "projects.string-context");
  }

  hashSourceText(text: string): string {
    return createHash("sha256").update(text.trim()).digest("hex");
  }

  async getCached(input: {
    organizationId: string;
    projectId: string;
    branchName?: string | null;
    sourcePath: string;
    stringKey: string;
    repositoryFullName: string;
    sourceText: string;
  }): Promise<string | null> {
    const [row] = await this.database
      .select({
        summary: schema.projectFileStringRepositoryContexts.summary,
        sourceTextHash: schema.projectFileStringRepositoryContexts.sourceTextHash,
      })
      .from(schema.projectFileStringRepositoryContexts)
      .where(
        and(
          eq(schema.projectFileStringRepositoryContexts.organizationId, input.organizationId),
          eq(schema.projectFileStringRepositoryContexts.projectId, input.projectId),
          eq(
            schema.projectFileStringRepositoryContexts.branchName,
            input.branchName || DEFAULT_PROJECT_BRANCH_NAME,
          ),
          eq(schema.projectFileStringRepositoryContexts.sourcePath, input.sourcePath),
          eq(schema.projectFileStringRepositoryContexts.stringKey, input.stringKey),
          eq(
            schema.projectFileStringRepositoryContexts.repositoryFullName,
            input.repositoryFullName,
          ),
          eq(schema.projectFileStringRepositoryContexts.status, "found"),
        ),
      )
      .limit(1);

    if (!row) {
      this.log.debug(
        {
          organizationId: input.organizationId,
          projectId: input.projectId,
          stringKey: input.stringKey,
          outcome: "miss",
        },
        "project file string context cache lookup",
      );
      return null;
    }

    const sourceTextHash = this.hashSourceText(input.sourceText);
    if (row.sourceTextHash !== sourceTextHash) {
      this.log.debug(
        {
          organizationId: input.organizationId,
          projectId: input.projectId,
          stringKey: input.stringKey,
          outcome: "stale",
        },
        "project file string context cache lookup",
      );
      return null;
    }

    this.log.debug(
      {
        organizationId: input.organizationId,
        projectId: input.projectId,
        stringKey: input.stringKey,
        outcome: "hit",
      },
      "project file string context cache lookup",
    );

    return row.summary;
  }

  async listCached(input: {
    organizationId: string;
    projectId: string;
    branchName?: string | null;
    sourcePath: string;
    stringKeys: string[];
    preferredRepositoryFullName?: string | null;
    sourceTextByKey: ReadonlyMap<string, string>;
  }): Promise<Map<string, string>> {
    if (input.stringKeys.length === 0) {
      return new Map();
    }

    const log = this.log.child({
      organizationId: input.organizationId,
      projectId: input.projectId,
      requestedKeyCount: input.stringKeys.length,
    });
    log.debug("listing cached project file string contexts");

    const sourceTextHashByKey = new Map<string, string>();
    for (const [stringKey, sourceText] of input.sourceTextByKey) {
      sourceTextHashByKey.set(stringKey, this.hashSourceText(sourceText));
    }

    const rows = await this.database
      .select({
        stringKey: schema.projectFileStringRepositoryContexts.stringKey,
        repositoryFullName: schema.projectFileStringRepositoryContexts.repositoryFullName,
        sourceTextHash: schema.projectFileStringRepositoryContexts.sourceTextHash,
        summary: schema.projectFileStringRepositoryContexts.summary,
        updatedAt: schema.projectFileStringRepositoryContexts.updatedAt,
      })
      .from(schema.projectFileStringRepositoryContexts)
      .where(
        and(
          eq(schema.projectFileStringRepositoryContexts.organizationId, input.organizationId),
          eq(schema.projectFileStringRepositoryContexts.projectId, input.projectId),
          eq(
            schema.projectFileStringRepositoryContexts.branchName,
            input.branchName || DEFAULT_PROJECT_BRANCH_NAME,
          ),
          eq(schema.projectFileStringRepositoryContexts.sourcePath, input.sourcePath),
          inArray(schema.projectFileStringRepositoryContexts.stringKey, input.stringKeys),
          eq(schema.projectFileStringRepositoryContexts.status, "found"),
        ),
      );

    const matchesByKey = new Map<string, ProjectFileStringRepositoryContextRecord[]>();
    for (const row of rows) {
      const sourceTextHash = sourceTextHashByKey.get(row.stringKey);
      if (!sourceTextHash) {
        continue;
      }

      if (row.sourceTextHash !== sourceTextHash) {
        continue;
      }

      const existing = matchesByKey.get(row.stringKey) ?? [];
      existing.push(row);
      matchesByKey.set(row.stringKey, existing);
    }

    const summaries = new Map<string, string>();
    for (const [stringKey, matches] of matchesByKey) {
      const preferred = input.preferredRepositoryFullName
        ? matches.find((match) => match.repositoryFullName === input.preferredRepositoryFullName)
        : undefined;
      const selected =
        preferred ??
        [...matches].sort((left, right) => right.updatedAt.getTime() - left.updatedAt.getTime())[0];
      if (selected) {
        summaries.set(stringKey, selected.summary);
      }
    }

    log.debug(
      {
        rowCount: rows.length,
        matchedKeyCount: summaries.size,
      },
      "listed cached project file string contexts",
    );

    return summaries;
  }

  /**
   * Saved repository context for strings across files, keyed by `stringContextKey`, for the
   * strings whose context still matches their source text. When several repositories answered
   * for a string, the most recent answer wins.
   */
  async listCachedForStrings(input: {
    organizationId: string;
    projectId: string;
    strings: { branchName: string; sourcePath: string; stringKey: string; sourceText: string }[];
  }): Promise<Map<string, string>> {
    const summaries = new Map<string, string>();
    if (input.strings.length === 0) {
      return summaries;
    }
    const hashByString = new Map(
      input.strings.map((item) => [
        stringContextKey(item.branchName, item.sourcePath, item.stringKey),
        this.hashSourceText(item.sourceText),
      ]),
    );
    const contexts = schema.projectFileStringRepositoryContexts;
    const rows = await this.database
      .select({
        branchName: contexts.branchName,
        sourcePath: contexts.sourcePath,
        stringKey: contexts.stringKey,
        sourceTextHash: contexts.sourceTextHash,
        summary: contexts.summary,
        updatedAt: contexts.updatedAt,
      })
      .from(contexts)
      .where(
        and(
          eq(contexts.organizationId, input.organizationId),
          eq(contexts.projectId, input.projectId),
          eq(contexts.status, "found"),
          inArray(contexts.branchName, [...new Set(input.strings.map((item) => item.branchName))]),
          inArray(contexts.sourcePath, [...new Set(input.strings.map((item) => item.sourcePath))]),
          inArray(contexts.stringKey, [...new Set(input.strings.map((item) => item.stringKey))]),
        ),
      );

    const updatedAtByString = new Map<string, number>();
    for (const row of rows) {
      const id = stringContextKey(row.branchName, row.sourcePath, row.stringKey);
      if (hashByString.get(id) !== row.sourceTextHash || !row.summary.trim()) {
        continue;
      }
      const updatedAt = row.updatedAt.getTime();
      if (updatedAt >= (updatedAtByString.get(id) ?? -Infinity)) {
        updatedAtByString.set(id, updatedAt);
        summaries.set(id, row.summary);
      }
    }
    return summaries;
  }

  async save(input: {
    organizationId: string;
    projectId: string;
    branchName?: string | null;
    sourcePath: string;
    stringKey: string;
    repositoryFullName: string;
    sourceText: string;
    summary: string;
    createdByUserId: string | null;
    status?: ProjectFileStringContextStatus;
    visualWorkflowRunId?: string | null;
  }): Promise<void> {
    const sourceTextHash = this.hashSourceText(input.sourceText);
    const now = new Date();

    await this.database
      .insert(schema.projectFileStringRepositoryContexts)
      .values({
        organizationId: input.organizationId,
        projectId: input.projectId,
        branchName: input.branchName || DEFAULT_PROJECT_BRANCH_NAME,
        sourcePath: input.sourcePath,
        stringKey: input.stringKey,
        repositoryFullName: input.repositoryFullName,
        sourceTextHash,
        summary: input.summary,
        status: input.status ?? "found",
        visualWorkflowRunId: input.visualWorkflowRunId ?? null,
        createdByUserId: input.createdByUserId,
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: [
          schema.projectFileStringRepositoryContexts.organizationId,
          schema.projectFileStringRepositoryContexts.projectId,
          schema.projectFileStringRepositoryContexts.branchName,
          schema.projectFileStringRepositoryContexts.sourcePath,
          schema.projectFileStringRepositoryContexts.stringKey,
          schema.projectFileStringRepositoryContexts.repositoryFullName,
        ],
        set: {
          sourceTextHash,
          summary: input.summary,
          status: input.status ?? "found",
          visualWorkflowRunId: input.visualWorkflowRunId ?? null,
          createdByUserId: input.createdByUserId,
          updatedAt: now,
        },
      });

    this.log.debug(
      {
        organizationId: input.organizationId,
        projectId: input.projectId,
        stringKey: input.stringKey,
        summaryLength: input.summary.length,
      },
      "saved project file string context cache entry",
    );
  }

  async resolveRepositoryFullName(input: {
    organizationId: string;
    repositoryFullName: string | null;
  }): Promise<Result<string, ProjectFileStringContextError>> {
    if (input.repositoryFullName) {
      return ok(input.repositoryFullName);
    }

    const repositories = await this.database
      .select({ fullName: schema.githubInstallationRepositories.fullName })
      .from(schema.githubInstallationRepositories)
      .where(
        and(
          eq(schema.githubInstallationRepositories.organizationId, input.organizationId),
          eq(schema.githubInstallationRepositories.enabled, true),
          eq(schema.githubInstallationRepositories.archived, false),
        ),
      )
      .limit(2);

    if (repositories.length === 0) {
      return err({
        code: "repository_not_enabled",
        message: "Enable one GitHub repository in Agent → GitHub before looking up string context.",
      });
    }

    if (repositories.length > 1) {
      return err({
        code: "repository_context_ambiguous",
        message:
          "More than one GitHub repository is enabled. Disable the extra repositories or specify the repository before looking up string context.",
      });
    }

    return ok(repositories[0].fullName);
  }

  async lookup(input: {
    organizationId: string;
    projectId: string;
    repositoryFullName: string | null;
    branchName?: string | null;
    sourcePath: string;
    key: string;
    text: string;
    context: string | null;
    localUserId: string;
    membershipRole: OrganizationMembershipRole;
    displayName: string | null;
    email: string | null;
    forceRefresh?: boolean;
  }): Promise<Result<{ summary: string; cached: boolean }, ProjectFileStringContextError>> {
    const log = this.log.child({
      organizationId: input.organizationId,
      projectId: input.projectId,
      stringKey: input.key,
      forceRefresh: input.forceRefresh ?? false,
    });
    log.debug("project file string context lookup started");

    const repositoryResult = await this.resolveRepositoryFullName({
      organizationId: input.organizationId,
      repositoryFullName: input.repositoryFullName,
    });
    if (isErr(repositoryResult)) {
      log.warn(
        { code: repositoryResult.error.code },
        "project file string context repository resolution failed",
      );
      return repositoryResult;
    }

    const repositoryFullName = repositoryResult.value;

    if (!input.forceRefresh) {
      const cachedSummary = await this.getCached({
        organizationId: input.organizationId,
        projectId: input.projectId,
        branchName: input.branchName,
        sourcePath: input.sourcePath,
        stringKey: input.key,
        repositoryFullName,
        sourceText: input.text,
      });

      if (cachedSummary) {
        log.info({ cached: true }, "project file string context lookup completed");
        return ok({ summary: cachedSummary, cached: true });
      }
    } else {
      log.debug({ forceRefresh: true }, "project file string context cache bypassed");
    }

    log.info({ cached: false }, "project file string context cache miss; running repository agent");

    const opened = await this.openRepositorySandbox({
      organizationId: input.organizationId,
      repositoryFullName,
      log,
    });
    if (isErr(opened)) {
      return opened;
    }
    const { githubContext } = opened.value;
    const sandboxId: string | null = opened.value.sandboxId;

    const conversationId = `project-file-context:${randomUUID()}`;
    const sourceTextHash = this.hashSourceText(input.text);
    const usageOperationKey = `project-file-string-context:${this.hashSourceText(
      [
        input.organizationId,
        input.projectId,
        repositoryFullName,
        input.sourcePath,
        input.key,
        sourceTextHash,
      ].join("\0"),
    )}:agent_runs`;
    const usageDimensions = {
      surface: "web",
      agent_surface: "project_file_string_context",
      subagent_type: "repository",
    };
    const toolContext: ToolContext = {
      conversationId,
      agentSession: { todos: [] },
      organizationId: input.organizationId,
      localUserId: input.localUserId,
      membershipRole: input.membershipRole,
      projectId: input.projectId,
      db: this.database,
      workMode: "read_only",
      repositorySource: "chat_ui",
      actor: {
        sourceUserId: input.localUserId,
        userId: input.localUserId,
        email: input.email ?? undefined,
        displayName: input.displayName ?? undefined,
        role: input.membershipRole,
      },
      sandboxId,
      githubContext,
    };

    ensureAgentSession(toolContext);
    log.debug(
      { conversationId, sandboxId },
      "project file string context repository agent starting",
    );

    const instructions = [
      buildRepositoryGitHubContextInstructions(githubContext),
      buildFindContextSkillInstructions({
        sourcePath: input.sourcePath,
        stringKey: input.key,
        sourceText: input.text,
        contextNote: input.context,
      }),
    ].join("\n\n");

    try {
      await reserveAgentRuntimeUsage({
        organizationId: input.organizationId,
        operationKey: usageOperationKey,
        source: "project_file_string_context_lookup",
        dimensions: usageDimensions,
      });

      const result = await runSubagent(
        "repository",
        {
          toolContext,
          task: `Find repository context for localization key "${input.key}".`,
          instructions,
        },
        { usageSource: "project_file_string_context_lookup" },
      );

      const summary = result.text.trim();
      if (!summary) {
        await trackSucceededAgentRuntimeUsage({
          organizationId: input.organizationId,
          operationKey: usageOperationKey,
          dimensions: usageDimensions,
        });

        log.warn(
          { code: "agent_failed" },
          "project file string context agent returned empty summary",
        );
        return err({
          code: "agent_failed",
          message: "The repository agent did not return any context for this string.",
        });
      }

      await this.save({
        organizationId: input.organizationId,
        projectId: input.projectId,
        branchName: input.branchName,
        sourcePath: input.sourcePath,
        stringKey: input.key,
        repositoryFullName,
        sourceText: input.text,
        summary,
        createdByUserId: input.localUserId,
      });

      await trackSucceededAgentRuntimeUsage({
        organizationId: input.organizationId,
        operationKey: usageOperationKey,
        dimensions: usageDimensions,
      });

      log.info(
        { cached: false, summaryLength: summary.length },
        "project file string context lookup completed",
      );
      return ok({ summary, cached: false });
    } catch (error) {
      log.error(
        { code: "agent_failed", err: serializeErrorForLog(error) },
        "project file string context agent lookup failed",
      );
      return err({
        code: "agent_failed",
        message: "Failed to look up repository context. Try again in a moment.",
      });
    } finally {
      if (sandboxId) {
        await stopRepositorySandbox(sandboxId).catch(() => undefined);
      }
    }
  }

  /** Resolves the repository's GitHub access and clones it into a sandbox the caller must stop. */
  private async openRepositorySandbox(input: {
    organizationId: string;
    repositoryFullName: string;
    log: Logger;
  }): Promise<
    Result<
      { githubContext: ResolvedRepositoryGitHubContext; sandboxId: string },
      ProjectFileStringContextError
    >
  > {
    const { log } = input;
    const resolution = await resolveWebProjectRepositoryGitHubContext({
      organizationId: input.organizationId,
      repositoryFullName: input.repositoryFullName,
    });

    if (resolution.status === "unresolved") {
      log.warn(
        { code: "repository_not_enabled" },
        "project file string context github context unresolved",
      );
      return err({
        code: "repository_not_enabled",
        message: resolution.followUp,
      });
    }

    if (resolution.status !== "resolved" || !resolution.context.resolved) {
      log.warn(
        { code: "repository_not_enabled" },
        "project file string context github context not resolved",
      );
      return err({
        code: "repository_not_enabled",
        message:
          "Connect and enable a GitHub repository in Agent → GitHub before looking up string context.",
      });
    }

    const githubContext = resolution.context;
    try {
      const sandboxId = await createRepositorySandbox(githubContext);
      return ok({ githubContext, sandboxId });
    } catch (error) {
      log.warn(
        { code: "repository_access_failed", err: serializeErrorForLog(error) },
        "project file string context sandbox creation failed",
      );
      return err({
        code: "repository_access_failed",
        message:
          "The GitHub App could not access this repository. Check that it is installed and enabled for this workspace.",
      });
    }
  }

  /**
   * Looks up repository context for several strings of one file with one sandbox and one agent
   * run, and saves a row for every string: `found` with the agent's summary, or `not_found` when
   * the agent found nothing or left the string out. Used by the Find string context workflow step,
   * which has no signed-in user, so rows carry the run instead of a creator.
   */
  async lookupBatch(input: {
    organizationId: string;
    projectId: string;
    branchName: string;
    sourcePath: string;
    repositoryFullName: string | null;
    items: StringContextBatchItem[];
    visualWorkflowRunId: string | null;
    usageOperationKey: string;
    /** Ends the agent run; the step passes its cancel signal and a deadline inside its slice. */
    signal?: AbortSignal;
  }): Promise<Result<StringContextBatchResult, ProjectFileStringContextError>> {
    const log = this.log.child({
      organizationId: input.organizationId,
      projectId: input.projectId,
      keyCount: input.items.length,
    });

    const repositoryResult = await this.resolveRepositoryFullName({
      organizationId: input.organizationId,
      repositoryFullName: input.repositoryFullName,
    });
    if (isErr(repositoryResult)) {
      return repositoryResult;
    }
    const repositoryFullName = repositoryResult.value;
    if (input.items.length === 0) {
      return ok({ repositoryFullName, found: [], notFound: [] });
    }

    if (input.signal?.aborted) {
      return err({ code: "agent_failed", message: "The lookup was cancelled before it started." });
    }

    const usageDimensions = {
      surface: "visual_workflow",
      agent_surface: "visual_workflow_string_context",
      subagent_type: "repository",
    };
    const opened = await this.openRepositorySandbox({
      organizationId: input.organizationId,
      repositoryFullName,
      log,
    });
    if (isErr(opened)) {
      return opened;
    }
    const { githubContext, sandboxId } = opened.value;

    const toolContext: ToolContext = {
      conversationId: `visual-workflow-string-context:${randomUUID()}`,
      agentSession: { todos: [] },
      organizationId: input.organizationId,
      localUserId: AUTOMATION_LOCAL_USER_ID,
      membershipRole: "member",
      projectId: input.projectId,
      db: this.database,
      workMode: "read_only",
      repositorySource: "chat_ui",
      actor: {
        sourceUserId: AUTOMATION_LOCAL_USER_ID,
        displayName: "Automation",
        role: "member",
      },
      sandboxId,
      githubContext,
    };
    ensureAgentSession(toolContext);

    try {
      await reserveAgentRuntimeUsage({
        organizationId: input.organizationId,
        operationKey: input.usageOperationKey,
        source: "visual_workflow_string_context",
        dimensions: usageDimensions,
      });

      const result = await runSubagent(
        "repository",
        {
          toolContext,
          task: `Find repository context for ${input.items.length} localization keys from "${input.sourcePath}".`,
          instructions: [
            buildRepositoryGitHubContextInstructions(githubContext),
            buildFindContextSkillInstructions({ sourcePath: input.sourcePath }),
            buildBatchFindContextRequest(input.items),
          ].join("\n\n"),
        },
        { usageSource: "visual_workflow_string_context" },
        { abortSignal: input.signal },
      );

      const answers = parseBatchFindContextAnswer(result.text, input.items.length);
      const found: string[] = [];
      const notFound: string[] = [];
      for (const [index, item] of input.items.entries()) {
        if (input.signal?.aborted) break;
        const answer = answers.get(index);
        const status: ProjectFileStringContextStatus =
          answer && answer.status === "found" && answer.summary ? "found" : "not_found";
        await this.save({
          organizationId: input.organizationId,
          projectId: input.projectId,
          branchName: input.branchName,
          sourcePath: input.sourcePath,
          stringKey: item.stringKey,
          repositoryFullName,
          sourceText: item.sourceText,
          summary: (answer?.summary ?? "").slice(0, MAX_SUMMARY_LENGTH),
          status,
          visualWorkflowRunId: input.visualWorkflowRunId,
          createdByUserId: null,
        });
        (status === "found" ? found : notFound).push(item.stringKey);
      }

      await trackSucceededAgentRuntimeUsage({
        organizationId: input.organizationId,
        operationKey: input.usageOperationKey,
        dimensions: usageDimensions,
      });
      log.info(
        { foundCount: found.length, notFoundCount: notFound.length },
        "project file string context batch lookup completed",
      );
      return ok({ repositoryFullName, found, notFound });
    } catch (error) {
      log.error(
        { code: "agent_failed", err: serializeErrorForLog(error) },
        "project file string context batch lookup failed",
      );
      return err({
        code: "agent_failed",
        message: "Failed to look up repository context. Try again in a moment.",
      });
    } finally {
      await stopRepositorySandbox(sandboxId).catch(() => undefined);
    }
  }

  async lookupCached(input: {
    organizationId: string;
    projectId: string;
    repositoryFullName: string | null;
    branchName?: string | null;
    sourcePath: string;
    key: string;
    text: string;
  }): Promise<Result<{ summary: string | null; cached: true }, ProjectFileStringContextError>> {
    const log = this.log.child({
      organizationId: input.organizationId,
      projectId: input.projectId,
      stringKey: input.key,
    });
    log.debug("project file string cached context lookup started");

    const summaries = await this.listCached({
      organizationId: input.organizationId,
      projectId: input.projectId,
      branchName: input.branchName,
      sourcePath: input.sourcePath,
      stringKeys: [input.key],
      preferredRepositoryFullName: input.repositoryFullName,
      sourceTextByKey: new Map([[input.key, input.text]]),
    });

    const summary = summaries.get(input.key) ?? null;

    log.debug(
      {
        cached: summary !== null,
        summaryLength: summary?.length ?? 0,
      },
      "project file string cached context lookup completed",
    );

    return ok({ summary, cached: true });
  }
}

export const projectStringContextService = new ProjectStringContextService();

export const hashProjectFileStringSourceText = (text: string) =>
  projectStringContextService.hashSourceText(text);

export const getCachedProjectFileStringRepositoryContext = (
  input: Parameters<ProjectStringContextService["getCached"]>[0],
) => projectStringContextService.getCached(input);

export const listCachedProjectFileStringRepositoryContexts = (
  input: Parameters<ProjectStringContextService["listCached"]>[0],
) => projectStringContextService.listCached(input);

export const listCachedProjectStringRepositoryContexts = (
  input: Parameters<ProjectStringContextService["listCachedForStrings"]>[0],
) => projectStringContextService.listCachedForStrings(input);

export const saveProjectFileStringRepositoryContext = (
  input: Parameters<ProjectStringContextService["save"]>[0],
) => projectStringContextService.save(input);

export const resolveProjectFileStringRepositoryFullName = (
  input: Parameters<ProjectStringContextService["resolveRepositoryFullName"]>[0],
) => projectStringContextService.resolveRepositoryFullName(input);

export const lookupProjectFileStringRepositoryContext = (
  input: Parameters<ProjectStringContextService["lookup"]>[0],
) => projectStringContextService.lookup(input);

export const lookupProjectFileStringRepositoryContextBatch = (
  input: Parameters<ProjectStringContextService["lookupBatch"]>[0],
) => projectStringContextService.lookupBatch(input);

export const lookupCachedProjectFileStringRepositoryContext = (
  input: Parameters<ProjectStringContextService["lookupCached"]>[0],
) => projectStringContextService.lookupCached(input);
