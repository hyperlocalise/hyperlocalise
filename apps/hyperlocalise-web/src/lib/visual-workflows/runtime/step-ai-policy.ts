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
import { and, eq, sql } from "drizzle-orm";

import { type AiDisabledBy, readAiDisabledByAny } from "@/lib/ai/ai-policy";
import { db, schema } from "@/lib/database/client";

import type { VisualWorkflowExecutionContext } from "./context";

type ContentSources = { projectIds: Set<string>; fileIds: Set<string>; jobIds: Set<string> };

const STORED_FILE_ID = /^file_[A-Za-z0-9_-]+$/;

function addSource(sources: ContentSources, key: string, value: string) {
  const id = value.trim();
  if (!id) return;
  if (/projectIds?$/i.test(key)) sources.projectIds.add(id);
  else if (/jobIds?$/i.test(key)) sources.jobIds.add(id);
  // A file wired into a step can sit under any name, and its id can't be taken for anything else.
  else if (STORED_FILE_ID.test(id)) sources.fileIds.add(id);
}

/** Every project, stored file and job that a trigger payload, an output or a config names. */
function collectSources(sources: ContentSources, value: unknown, key = "") {
  if (typeof value === "string") {
    addSource(sources, key, value);
  } else if (Array.isArray(value)) {
    for (const entry of value) collectSources(sources, entry, key);
  } else if (value && typeof value === "object") {
    for (const [name, entry] of Object.entries(value)) collectSources(sources, entry, name);
  }
}

/**
 * What the whole run has read so far. Steps can pass on plain text, such as a file's content, so an
 * AI step can't tell from its own input where the text came from. Runs of one trace are a workflow
 * and those it calls: a called workflow gets only the values it was given.
 */
async function collectRunSources(
  sources: ContentSources,
  input: { organizationId: string; runId: string },
) {
  const runs = schema.visualWorkflowRuns;
  const nodeRuns = schema.visualWorkflowNodeRuns;
  const sameTrace = sql`${runs.traceId} = (
    select current_run.trace_id from ${runs} current_run
    where current_run.id = ${input.runId} and current_run.organization_id = ${input.organizationId}
  )`;
  const config = (name: string) =>
    sql<string | null>`${nodeRuns.inputSnapshot} -> 'config' ->> ${name}::text`;
  const [traceRuns, steps] = await Promise.all([
    db
      .select({
        projectId: schema.visualWorkflows.projectId,
        // The definition names projects of steps that have not run.
        trigger: sql<unknown>`${runs.inputSnapshot} - 'definitionSnapshot'`,
      })
      .from(runs)
      .innerJoin(schema.visualWorkflows, eq(schema.visualWorkflows.id, runs.visualWorkflowId))
      .where(and(eq(runs.organizationId, input.organizationId), sameTrace)),
    db
      .selectDistinct({
        projectId: config("projectId"),
        fileId: config("fileId"),
        sourceFileId: config("sourceFileId"),
        jobId: config("jobId"),
      })
      .from(nodeRuns)
      .innerJoin(runs, eq(runs.id, nodeRuns.runId))
      .where(and(eq(runs.organizationId, input.organizationId), sameTrace)),
  ]);
  collectSources(sources, traceRuns);
  collectSources(sources, steps);
}

/**
 * The widest switch that has AI off for an AI step: for the workspace, or for any project whose
 * content the run has read. The step's prompt may hold that content, so off wins.
 */
export async function readStepAiDisabledBy(input: {
  organizationId: string;
  visualWorkflowId?: string;
  visualWorkflowRunId?: string;
  context: VisualWorkflowExecutionContext;
  config: unknown;
}): Promise<AiDisabledBy | null> {
  const sources: ContentSources = {
    projectIds: new Set(),
    fileIds: new Set(),
    jobIds: new Set(),
  };
  collectSources(sources, input.context.trigger);
  collectSources(sources, input.context.nodes);
  collectSources(sources, input.config);
  if (input.visualWorkflowRunId) {
    await collectRunSources(sources, {
      organizationId: input.organizationId,
      runId: input.visualWorkflowRunId,
    });
  } else if (input.visualWorkflowId) {
    const [workflow] = await db
      .select({ projectId: schema.visualWorkflows.projectId })
      .from(schema.visualWorkflows)
      .where(
        and(
          eq(schema.visualWorkflows.id, input.visualWorkflowId),
          eq(schema.visualWorkflows.organizationId, input.organizationId),
        ),
      )
      .limit(1);
    collectSources(sources, workflow);
  }
  return readAiDisabledByAny({
    organizationId: input.organizationId,
    projectIds: [...sources.projectIds],
    fileIds: [...sources.fileIds],
    jobIds: [...sources.jobIds],
  });
}
