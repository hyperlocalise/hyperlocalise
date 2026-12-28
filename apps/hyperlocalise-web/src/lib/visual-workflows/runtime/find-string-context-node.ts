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
import { createHash } from "node:crypto";

import { and, asc, eq, inArray } from "drizzle-orm";

import { ensureAiFeaturesAllowed } from "@/lib/billing/ai-features";
import { db, schema } from "@/lib/database/client";
import { isErr } from "@/lib/primitives/result/results";
import { DEFAULT_PROJECT_BRANCH_NAME } from "@/lib/projects/branches/project-branch-name";
import {
  hashProjectFileStringSourceText,
  lookupProjectFileStringRepositoryContextBatch,
  MAX_STRING_CONTEXT_AGENT_REPOSITORIES,
  resolveProjectFileStringContextCandidates,
  type StringContextBatchItem,
} from "@/lib/projects/string-context/project-string-context-service";
import { parseRepositoryRefKey, repositoryCacheName } from "@/lib/repositories/repository-ref";

import type { VisualWorkflowNodeExecutionResult } from "./execution-result";
import { WORKFLOW_LIMITS } from "./limits";

type SourceString = StringContextBatchItem & { sourceTextHash: string };

type SavedContext = {
  sourceTextHash: string;
  status: string;
  visualWorkflowRunId: string | null;
  updatedAt: Date;
};

export type FindStringContextPlan = {
  /** Strings looked up since this run started (by this run, or by another lookup meanwhile). */
  foundThisRun: string[];
  notFoundThisRun: string[];
  /** Strings that had context for their current text before this run and were left alone. */
  skipped: string[];
  /** Strings an earlier lookup found nothing for, recently enough not to search again yet. */
  previouslyNotFound: string[];
  /** Strings still to look up, in this run's order, before the step's limit is applied. */
  pending: SourceString[];
};

/**
 * Sorts a file's strings for one try of the step. A string saved since the run started is done,
 * so a try after a yield or a retry carries on where the last one stopped, and a string another
 * run saved meanwhile is not looked up twice. Otherwise a string is pending when it has no saved
 * answer for its current text, when its not-found answer is older than the retry window, or
 * always when `refresh` is set. Pending strings are ordered by a hash of the run and key, so two
 * runs on one file mostly take different batches, and a retry takes the same one.
 */
export function planFindStringContext(input: {
  strings: SourceString[];
  saved: ReadonlyMap<string, SavedContext>;
  refresh: boolean;
  visualWorkflowRunId: string;
  runStartedAt: Date | null;
  now: Date;
}): FindStringContextPlan {
  const plan: FindStringContextPlan = {
    foundThisRun: [],
    notFoundThisRun: [],
    skipped: [],
    previouslyNotFound: [],
    pending: [],
  };
  for (const item of input.strings) {
    const saved = input.saved.get(item.stringKey);
    const current = saved?.sourceTextHash === item.sourceTextHash ? saved : undefined;
    const savedThisRun =
      current &&
      (current.visualWorkflowRunId === input.visualWorkflowRunId ||
        (input.runStartedAt !== null && current.updatedAt >= input.runStartedAt));
    if (current && savedThisRun) {
      (current.status === "found" ? plan.foundThisRun : plan.notFoundThisRun).push(item.stringKey);
    } else if (current && !input.refresh && current.status === "found") {
      plan.skipped.push(item.stringKey);
    } else if (
      current &&
      !input.refresh &&
      input.now.getTime() - current.updatedAt.getTime() <
        WORKFLOW_LIMITS.stringContextNotFoundRetryMs
    ) {
      plan.previouslyNotFound.push(item.stringKey);
    } else {
      plan.pending.push(item);
    }
  }
  const order = (item: SourceString) =>
    createHash("sha256").update(`${input.visualWorkflowRunId}\0${item.stringKey}`).digest("hex");
  const orderByKey = new Map(plan.pending.map((item) => [item.stringKey, order(item)] as const));
  plan.pending.sort((left, right) =>
    orderByKey.get(left.stringKey)!.localeCompare(orderByKey.get(right.stringKey)!),
  );
  return plan;
}

async function loadSourceStrings(input: {
  organizationId: string;
  projectId: string;
  sourcePath: string;
  branchName: string;
}): Promise<SourceString[]> {
  const keys = schema.projectTranslationKeys;
  const files = schema.repositorySourceFiles;
  const rows = await db
    .select({ key: keys.key, sourceText: keys.sourceText, context: keys.context })
    .from(keys)
    .innerJoin(files, eq(files.id, keys.repositorySourceFileId))
    .where(
      and(
        eq(keys.organizationId, input.organizationId),
        eq(keys.projectId, input.projectId),
        eq(keys.isHidden, false),
        eq(files.sourcePath, input.sourcePath),
        eq(files.branchName, input.branchName),
      ),
    )
    .orderBy(asc(keys.key));

  return rows
    .filter((row) => row.sourceText.trim())
    .map((row) => ({
      stringKey: row.key,
      sourceText: row.sourceText,
      contextNote: row.context,
      sourceTextHash: hashProjectFileStringSourceText(row.sourceText),
    }));
}

async function loadSavedContexts(input: {
  organizationId: string;
  projectId: string;
  branchName: string;
  sourcePath: string;
  repositoryFullNames: string[];
}): Promise<Map<string, SavedContext>> {
  const contexts = schema.projectFileStringRepositoryContexts;
  const rows = await db
    .select({
      stringKey: contexts.stringKey,
      sourceTextHash: contexts.sourceTextHash,
      status: contexts.status,
      visualWorkflowRunId: contexts.visualWorkflowRunId,
      updatedAt: contexts.updatedAt,
    })
    .from(contexts)
    .where(
      and(
        eq(contexts.organizationId, input.organizationId),
        eq(contexts.projectId, input.projectId),
        eq(contexts.branchName, input.branchName),
        eq(contexts.sourcePath, input.sourcePath),
        inArray(contexts.repositoryFullName, input.repositoryFullNames),
      ),
    );
  // With several repositories, a string found in any of them counts as found; otherwise the
  // latest answer stands.
  const saved = new Map<string, SavedContext>();
  for (const row of rows) {
    const current = saved.get(row.stringKey);
    const better =
      !current ||
      (row.status === "found" && current.status !== "found") ||
      (row.status === current.status && row.updatedAt > current.updatedAt);
    if (better) {
      saved.set(row.stringKey, row);
    }
  }
  return saved;
}

/**
 * Find string context: looks up repository context for a source file's strings one batch at a
 * time. Each batch is one repository-agent run in one durable slice; while strings remain, the
 * step yields and the next slice runs it again, and it finishes with the totals for the run.
 * `truncated` is true when strings were left because the step reached `maxKeys`.
 */
export async function runFindStringContextAction(input: {
  organizationId: string;
  projectId: string;
  sourcePath: string;
  branchName: string;
  repositoryFullName: string;
  refresh: boolean;
  maxKeys: number;
  visualWorkflowRunId?: string;
  idempotencyKey?: string;
  signal?: AbortSignal;
}): Promise<VisualWorkflowNodeExecutionResult> {
  if (!input.projectId) {
    return { ok: false, error: { code: "missing_project", message: "Project is required." } };
  }
  const visualWorkflowRunId = input.visualWorkflowRunId;
  if (!visualWorkflowRunId) {
    // Each try picks up after the strings its run saved, so the step only runs inside a run.
    return {
      ok: false,
      error: { code: "missing_run", message: "Find string context runs only in a workflow run." },
    };
  }
  if (!input.sourcePath) {
    return {
      ok: false,
      error: { code: "missing_source_path", message: "Source file path is required." },
    };
  }

  const aiFeatures = await ensureAiFeaturesAllowed({
    organizationId: input.organizationId,
    projectId: input.projectId,
  });
  if (isErr(aiFeatures)) {
    return {
      ok: false,
      error: { code: aiFeatures.error.code, message: aiFeatures.error.message },
    };
  }

  // The step's repository is a `provider:fullName` key (a bare `owner/repo` still means
  // GitHub), or empty for the project's repositories.
  const namedRepository = input.repositoryFullName
    ? (parseRepositoryRefKey(input.repositoryFullName) ?? {
        provider: "github" as const,
        fullName: input.repositoryFullName,
      })
    : null;
  const candidates = await resolveProjectFileStringContextCandidates({
    organizationId: input.organizationId,
    projectId: input.projectId,
    sourcePath: input.sourcePath,
    repositories: namedRepository ? [namedRepository] : null,
  });
  if (isErr(candidates)) {
    return { ok: false, error: { ...candidates.error } };
  }
  const repositories = candidates.value
    .slice(0, MAX_STRING_CONTEXT_AGENT_REPOSITORIES)
    .map((candidate) => candidate.repository);
  const repositoryFullNames = repositories.map(repositoryCacheName);
  const repositoryFullName = repositoryFullNames.join(", ");
  const branchName = input.branchName || DEFAULT_PROJECT_BRANCH_NAME;
  const maxKeys = Math.min(Math.max(1, input.maxKeys), WORKFLOW_LIMITS.stringContextMaxKeys);

  const strings = await loadSourceStrings({
    organizationId: input.organizationId,
    projectId: input.projectId,
    sourcePath: input.sourcePath,
    branchName,
  });

  const [run] = await db
    .select({ startedAt: schema.visualWorkflowRuns.startedAt })
    .from(schema.visualWorkflowRuns)
    .where(
      and(
        eq(schema.visualWorkflowRuns.id, visualWorkflowRunId),
        eq(schema.visualWorkflowRuns.organizationId, input.organizationId),
      ),
    )
    .limit(1);
  const runStartedAt = run?.startedAt ? new Date(run.startedAt) : null;

  const loadPlan = async () =>
    planFindStringContext({
      strings,
      saved: await loadSavedContexts({
        organizationId: input.organizationId,
        projectId: input.projectId,
        branchName,
        sourcePath: input.sourcePath,
        repositoryFullNames,
      }),
      refresh: input.refresh,
      visualWorkflowRunId,
      runStartedAt,
      now: new Date(),
    });

  let plan = await loadPlan();
  const budget = maxKeys - plan.foundThisRun.length - plan.notFoundThisRun.length;
  const batch = plan.pending.slice(0, Math.min(WORKFLOW_LIMITS.stringContextBatchSize, budget));
  if (batch.length > 0 && !input.signal?.aborted) {
    const batchHash = createHash("sha256")
      .update(batch.map((item) => `${item.stringKey}\0${item.sourceTextHash}`).join("\0"))
      .digest("hex")
      .slice(0, 32);
    const timeout = AbortSignal.timeout(WORKFLOW_LIMITS.stringContextBatchTimeoutMs);
    const result = await lookupProjectFileStringRepositoryContextBatch({
      organizationId: input.organizationId,
      projectId: input.projectId,
      branchName,
      sourcePath: input.sourcePath,
      repositoryFullName: null,
      repositories,
      items: batch.map(({ sourceTextHash: _hash, ...item }) => item),
      visualWorkflowRunId,
      usageOperationKey: `visual-workflow-string-context:${input.idempotencyKey ?? visualWorkflowRunId}:${batchHash}:agent_runs`,
      signal: input.signal ? AbortSignal.any([input.signal, timeout]) : timeout,
    });
    if (isErr(result)) {
      // A failed agent run is not tried again inside this slice: another try could run past the
      // step's time limit. The step's On error setting and the run's retry handle it instead.
      return { ok: false, error: { ...result.error, automaticRetry: false } };
    }
    if (plan.pending.length > batch.length && budget > batch.length) {
      // The next slice runs this step again and picks up after the strings just saved.
      return {
        ok: false,
        error: { code: "yield_execution", message: "Looking up context for the next strings." },
      };
    }
    plan = await loadPlan();
  }

  const foundKeys = plan.foundThisRun;
  const notFoundKeys = plan.notFoundThisRun;
  const truncated = plan.pending.length > 0;

  return {
    ok: true,
    output: {
      repositoryFullName,
      sourcePath: input.sourcePath,
      foundCount: foundKeys.length,
      notFoundCount: notFoundKeys.length,
      skippedCount: plan.skipped.length,
      previouslyNotFoundCount: plan.previouslyNotFound.length,
      truncated,
      foundKeys,
      notFoundKeys,
    },
  };
}
