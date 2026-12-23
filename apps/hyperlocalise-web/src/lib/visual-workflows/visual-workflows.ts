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
import "server-only";
import { hasLiteralHttpCredentials } from "./validation/credential-policy";

import { isDeepStrictEqual } from "node:util";

import { and, desc, eq, isNull, isNotNull, lte, asc, ne } from "drizzle-orm";

import { db, schema, type DatabaseClient } from "@/lib/database/client";
import { err, isErr, ok, type Result } from "@/lib/primitives/result/results";
import { optionalProjectIdSchema } from "@/lib/projects/identity/project-id";

import { resolveNextRunAtForVisualWorkflow } from "./dispatch/schedule";
import {
  getVisualWorkflowTriggerNode,
  resolveVisualWorkflowTriggerFingerprint,
  validateActiveVisualWorkflowTrigger,
} from "./dispatch/trigger-matching";

import {
  createEmptyVisualWorkflowDefinition,
  fromVisualWorkflowV3Definition,
} from "./schema/serializers";
import type { VisualWorkflowDefinition, VisualWorkflowV3Definition } from "./schema/types";
import { listUnreadableReferenceIssues } from "./validation/unreadable-references";
import { validateVisualWorkflowDefinition } from "./validation/validate-workflow";
import { stampEmailNodePipesUsersOnDefinition } from "./stamp-email-node-pipes-users";
import type { VisualWorkflowTestSetup } from "./editor/visual-workflow-test-data";
import { encryptVisualWorkflowTestSetup } from "./visual-workflow-test-setup";
import type {
  VisualWorkflowRecord,
  VisualWorkflowStatus,
  VisualWorkflowValidationError,
} from "./visual-workflow-types";
import { parseVisualWorkflowV3Definition } from "./schema/definition-migration";
import {
  compileVisualWorkflowV3Definition,
  toVisualWorkflowExecutionDefinition,
} from "./validation/compile-workflow-v3";
import {
  validateSubworkflowCalls,
  type SubworkflowVersionResolution,
} from "./validation/subworkflow-validation";

type VisualWorkflowRow = typeof schema.visualWorkflows.$inferSelect;

function isReusableManualWorkflow(definition: VisualWorkflowV3Definition): boolean {
  return (
    getVisualWorkflowTriggerNode(definition)?.config.kind === "trigger.manual" &&
    definition.nodes.some((node) => node.config.kind === "flow.return")
  );
}

function toIsoString(value: Date): string {
  return value.toISOString();
}

function mapVisualWorkflowRow(row: VisualWorkflowRow): VisualWorkflowRecord | null {
  let definition: VisualWorkflowV3Definition;

  try {
    definition = parseVisualWorkflowV3Definition(row.definition);
  } catch {
    return null;
  }

  let publishedDefinition: VisualWorkflowV3Definition | null = null;

  if (row.publishedDefinition !== null) {
    try {
      publishedDefinition = parseVisualWorkflowV3Definition(row.publishedDefinition);
    } catch {
      return null;
    }
  }

  return {
    id: row.id,
    organizationId: row.organizationId,
    authorUserId: row.authorUserId,
    projectId: row.projectId,
    status: row.status,
    name: row.name,
    definition,
    definitionVersion: row.definitionVersion,
    revision: row.revision,
    publishedVersion: row.publishedVersion,
    publishedDefinition,
    triggerFingerprint: row.triggerFingerprint,
    nextRunAt: row.nextRunAt ? toIsoString(row.nextRunAt) : null,
    createdAt: toIsoString(row.createdAt),
    updatedAt: toIsoString(row.updatedAt),
  };
}

function validateVisualWorkflowPayload(input: {
  name: string;
  definition: unknown;
  draft?: boolean;
}): Result<VisualWorkflowV3Definition, VisualWorkflowValidationError> {
  let normalized: VisualWorkflowV3Definition;

  try {
    normalized = {
      ...parseVisualWorkflowV3Definition(input.definition),
      name: input.name.trim(),
    };
  } catch {
    return err({
      code: "invalid_definition",
      message: "Workflow definition is invalid.",
    });
  }

  if (normalized.nodes.some(hasLiteralHttpCredentials)) {
    return err({
      code: "invalid_definition",
      message: "Use credential references for sensitive fields.",
    });
  }

  const compiled = compileVisualWorkflowV3Definition(normalized);
  const execution = toVisualWorkflowExecutionDefinition(compiled);

  const issues = [
    ...compiled.issues,
    ...(input.draft
      ? normalized.nodes
          .filter(
            (node) =>
              node.config.kind === "action.http" &&
              (node.config.auth?.token ||
                node.config.headers?.some(
                  (header) =>
                    /^(authorization|x-api-key|cookie)$/i.test(header.key) && header.value,
                )),
          )
          .map((node) => ({
            code: "invalid_node_config",
            nodeId: node.id,
          }))
      : [
          ...validateVisualWorkflowDefinition(execution),
          ...listUnreadableReferenceIssues(execution),
        ]),
  ];

  if (issues.length > 0) {
    return err({
      code: "invalid_graph",
      issues,
    });
  }

  return ok(normalized);
}

function resolveWorkflowSchedulingMetadata(input: {
  workflowId: string;
  status: VisualWorkflowStatus;
  definition: VisualWorkflowV3Definition;
  from?: Date;
}): { triggerFingerprint: string | null; nextRunAt: Date | null } {
  const triggerFingerprint = resolveVisualWorkflowTriggerFingerprint({
    id: input.workflowId,
    definition: input.definition,
  });
  const nextRunAt = resolveNextRunAtForVisualWorkflow(
    { status: input.status, definition: input.definition },
    input.from,
  );
  return { triggerFingerprint, nextRunAt };
}

function schedulingConfigChanged(input: {
  existing: VisualWorkflowRecord;
  nextDefinition: VisualWorkflowV3Definition;
  nextStatus: VisualWorkflowStatus;
}): boolean {
  if (input.existing.status !== input.nextStatus) {
    return true;
  }

  const existingTrigger = getVisualWorkflowTriggerNode(
    input.existing.publishedDefinition ?? input.existing.definition,
  );
  const nextTrigger = getVisualWorkflowTriggerNode(input.nextDefinition);

  return (
    existingTrigger?.type !== nextTrigger?.type ||
    JSON.stringify(existingTrigger?.config) !== JSON.stringify(nextTrigger?.config)
  );
}

async function projectExists(input: {
  organizationId: string;
  projectId: string;
  dbClient: DatabaseClient;
}) {
  const [project] = await input.dbClient
    .select({ id: schema.projects.id })
    .from(schema.projects)
    .where(
      and(
        eq(schema.projects.organizationId, input.organizationId),
        eq(schema.projects.id, input.projectId),
      ),
    )
    .limit(1);

  return Boolean(project);
}

/** The name of a project in the organization, or null when there is none by that id. */
export async function getVisualWorkflowProjectName(input: {
  organizationId: string;
  projectId: string;
  dbClient?: DatabaseClient;
}): Promise<string | null> {
  const dbClient = input.dbClient ?? db;
  const [project] = await dbClient
    .select({ name: schema.projects.name })
    .from(schema.projects)
    .where(
      and(
        eq(schema.projects.organizationId, input.organizationId),
        eq(schema.projects.id, input.projectId),
      ),
    )
    .limit(1);

  return project?.name ?? null;
}

export async function listVisualWorkflows(input: {
  organizationId: string;
  projectId?: string | null;
  status?: VisualWorkflowStatus;
  limit?: number;
  offset?: number;
  dbClient?: DatabaseClient;
}): Promise<VisualWorkflowRecord[]> {
  const dbClient = input.dbClient ?? db;
  const limit = input.limit ?? 50;
  const offset = input.offset ?? 0;
  const projectId = optionalProjectIdSchema.safeParse(input.projectId).data ?? null;

  const conditions = [eq(schema.visualWorkflows.organizationId, input.organizationId)];
  if (input.status) {
    conditions.push(eq(schema.visualWorkflows.status, input.status));
  } else {
    conditions.push(ne(schema.visualWorkflows.status, "archived"));
  }
  if (projectId) {
    conditions.push(eq(schema.visualWorkflows.projectId, projectId));
  } else if (input.projectId === null) {
    conditions.push(isNull(schema.visualWorkflows.projectId));
  }

  const rows = await dbClient
    .select()
    .from(schema.visualWorkflows)
    .where(and(...conditions))
    .orderBy(desc(schema.visualWorkflows.updatedAt))
    .limit(limit)
    .offset(offset);

  return rows
    .map((row) => mapVisualWorkflowRow(row))
    .filter((row): row is VisualWorkflowRecord => row !== null);
}

export async function getVisualWorkflowById(input: {
  organizationId: string;
  visualWorkflowId: string;
  dbClient?: DatabaseClient;
}): Promise<VisualWorkflowRecord | null> {
  const dbClient = input.dbClient ?? db;
  const [row] = await dbClient
    .select()
    .from(schema.visualWorkflows)
    .where(
      and(
        eq(schema.visualWorkflows.organizationId, input.organizationId),
        eq(schema.visualWorkflows.id, input.visualWorkflowId),
      ),
    )
    .limit(1);

  if (!row) {
    return null;
  }

  return mapVisualWorkflowRow(row);
}

export async function createVisualWorkflow(input: {
  organizationId: string;
  authorUserId?: string | null;
  actorWorkosUserId?: string | null;
  projectId?: string | null;
  name?: string;
  definition?: VisualWorkflowDefinition | VisualWorkflowV3Definition;
  status?: VisualWorkflowStatus;
  dbClient?: DatabaseClient;
}): Promise<
  Result<VisualWorkflowRecord, VisualWorkflowValidationError | { code: "project_not_found" }>
> {
  const dbClient = input.dbClient ?? db;
  const projectId = optionalProjectIdSchema.safeParse(input.projectId).data ?? null;

  if (projectId) {
    const found = await projectExists({
      organizationId: input.organizationId,
      projectId,
      dbClient,
    });
    if (!found) {
      return err({ code: "project_not_found" });
    }
  }

  const definition =
    input.definition ??
    createEmptyVisualWorkflowDefinition(input.name?.trim() || "Untitled workflow");
  const stampedDefinition = stampEmailNodePipesUsersOnDefinition({
    definition,
    actorWorkosUserId: input.actorWorkosUserId,
  });
  const name = input.name?.trim() || stampedDefinition.name;

  const validated = validateVisualWorkflowPayload({
    name,
    definition: stampedDefinition,
    draft: true,
  });
  if (isErr(validated)) {
    return validated;
  }

  const status = "draft" as const;

  const created = await dbClient.transaction(async (tx) => {
    const [row] = await tx
      .insert(schema.visualWorkflows)
      .values({
        organizationId: input.organizationId,
        authorUserId: input.authorUserId ?? null,
        projectId,
        status,
        name: validated.value.name,
        definition: validated.value,
        definitionVersion: 1,
      })
      .returning();

    const scheduling = resolveWorkflowSchedulingMetadata({
      workflowId: row.id,
      status: row.status,
      definition: validated.value,
    });

    const [scheduledRow] = await tx
      .update(schema.visualWorkflows)
      .set({
        triggerFingerprint: scheduling.triggerFingerprint,
        nextRunAt: scheduling.nextRunAt,
        updatedAt: new Date(),
      })
      .where(eq(schema.visualWorkflows.id, row.id))
      .returning();

    return scheduledRow;
  });

  const mapped = mapVisualWorkflowRow(created);
  if (!mapped) {
    return err({
      code: "invalid_definition",
      message: "Created workflow definition could not be read back.",
    });
  }

  return ok(mapped);
}

export async function updateVisualWorkflow(input: {
  expectedRevision?: number;
  organizationId: string;
  visualWorkflowId: string;
  actorWorkosUserId?: string | null;
  name?: string;
  definition?: VisualWorkflowDefinition | VisualWorkflowV3Definition;
  status?: VisualWorkflowStatus;
  projectId?: string | null;
  /** The editor's test data and test run choices, saved in the same write as the draft. */
  testSetup?: VisualWorkflowTestSetup;
  dbClient?: DatabaseClient;
}): Promise<
  Result<
    VisualWorkflowRecord,
    | VisualWorkflowValidationError
    | { code: "visual_workflow_not_found" }
    | { code: "project_not_found" }
  >
> {
  const dbClient = input.dbClient ?? db;
  const existing = await getVisualWorkflowById({
    organizationId: input.organizationId,
    visualWorkflowId: input.visualWorkflowId,
    dbClient,
  });

  if (!existing) {
    return err({ code: "visual_workflow_not_found" });
  }

  // Soft-deleted workflows must stay archived. A stale PATCH (or Activate)
  // after DELETE must not resurrect dispatch by rewriting status/fingerprint.
  if (existing.status === "archived") {
    return err({ code: "visual_workflow_not_found" });
  }

  if (input.expectedRevision !== undefined && input.expectedRevision !== existing.revision)
    return err({ code: "version_conflict", message: "Workflow changed. Reload before saving." });

  const projectId =
    input.projectId === undefined
      ? existing.projectId
      : (optionalProjectIdSchema.safeParse(input.projectId).data ?? null);

  if (projectId) {
    const found = await projectExists({
      organizationId: input.organizationId,
      projectId,
      dbClient,
    });
    if (!found) {
      return err({ code: "project_not_found" });
    }
  }

  const nextName = input.name?.trim() || existing.name;
  const nextDefinition = input.definition ?? existing.definition;
  const stampedDefinition = stampEmailNodePipesUsersOnDefinition({
    definition: {
      ...nextDefinition,
      name: nextName,
    },
    previousDefinition: existing.definition,
    actorWorkosUserId: input.actorWorkosUserId,
  });

  const validated = validateVisualWorkflowPayload({
    name: nextName,
    definition: stampedDefinition,
    draft: true,
  });
  if (isErr(validated)) {
    return validated;
  }

  const nextStatus = input.status ?? existing.status;
  if (nextStatus === "active") {
    if (!existing.publishedDefinition)
      return err({ code: "invalid_definition", message: "Publish a version before activating." });
    const activeTrigger = isReusableManualWorkflow(existing.publishedDefinition)
      ? ({ ok: true } as const)
      : validateActiveVisualWorkflowTrigger(existing.publishedDefinition);
    if (!activeTrigger.ok) {
      return err({ code: "invalid_active_trigger", message: activeTrigger.message });
    }
  }

  // The database keeps the keys of a stored definition in its own order, so compare the content.
  const definitionChanged = !isDeepStrictEqual(
    existing.definition,
    JSON.parse(JSON.stringify(validated.value)),
  );
  const schedulingChanged = schedulingConfigChanged({
    existing,
    nextDefinition: existing.publishedDefinition ?? validated.value,
    nextStatus,
  });
  const scheduling = resolveWorkflowSchedulingMetadata({
    workflowId: existing.id,
    status: nextStatus,
    definition: existing.publishedDefinition ?? validated.value,
  });
  const resolvedNextRunAt = schedulingChanged
    ? scheduling.nextRunAt
    : existing.nextRunAt
      ? new Date(existing.nextRunAt)
      : null;
  const resolvedTriggerFingerprint = schedulingChanged
    ? scheduling.triggerFingerprint
    : existing.triggerFingerprint;
  const encryptedTestSetup = input.testSetup
    ? encryptVisualWorkflowTestSetup(
        input.testSetup,
        validated.value.nodes.map((node) => node.id),
      )
    : undefined;

  const [row] = await dbClient
    .update(schema.visualWorkflows)
    .set({
      ...(encryptedTestSetup ? { encryptedTestSetup } : {}),
      name: validated.value.name,
      revision: existing.revision + 1,
      definition: validated.value,
      status: nextStatus,
      projectId,
      definitionVersion: definitionChanged
        ? existing.definitionVersion + 1
        : existing.definitionVersion,
      triggerFingerprint: resolvedTriggerFingerprint,
      nextRunAt: resolvedNextRunAt,
    })
    .where(
      and(
        eq(schema.visualWorkflows.organizationId, input.organizationId),
        eq(schema.visualWorkflows.id, input.visualWorkflowId),
        eq(schema.visualWorkflows.revision, existing.revision),
        // CAS: lose the race to delete rather than overwrite archived.
        ne(schema.visualWorkflows.status, "archived"),
      ),
    )
    .returning();

  if (!row) {
    return err({ code: "version_conflict", message: "Workflow changed. Reload before saving." });
  }

  const mapped = mapVisualWorkflowRow(row);
  if (!mapped) {
    return err({
      code: "invalid_definition",
      message: "Updated workflow definition could not be read back.",
    });
  }

  return ok(mapped);
}

export async function deleteVisualWorkflow(input: {
  organizationId: string;
  visualWorkflowId: string;
  dbClient?: DatabaseClient;
}): Promise<Result<VisualWorkflowRecord, { code: "visual_workflow_not_found" }>> {
  const dbClient = input.dbClient ?? db;
  const existing = await getVisualWorkflowById({
    organizationId: input.organizationId,
    visualWorkflowId: input.visualWorkflowId,
    dbClient,
  });

  if (!existing) {
    return err({ code: "visual_workflow_not_found" });
  }

  if (existing.status === "archived") {
    return ok(existing);
  }

  const [row] = await dbClient
    .update(schema.visualWorkflows)
    .set({
      status: "archived",
      triggerFingerprint: null,
      nextRunAt: null,
    })
    .where(
      and(
        eq(schema.visualWorkflows.organizationId, input.organizationId),
        eq(schema.visualWorkflows.id, input.visualWorkflowId),
      ),
    )
    .returning();

  const mapped = mapVisualWorkflowRow(row);
  if (!mapped) {
    return err({ code: "visual_workflow_not_found" });
  }

  return ok(mapped);
}

export function visualWorkflowEditorStateFromRecord(record: VisualWorkflowRecord) {
  return fromVisualWorkflowV3Definition({
    ...record.definition,
    name: record.name,
  });
}

/**
 * An active workflow with its published definition, found by id alone. Only for callers that
 * prove access another way, such as a webhook token.
 */
export async function getActivePublishedVisualWorkflowById(input: {
  visualWorkflowId: string;
  dbClient?: DatabaseClient;
}): Promise<VisualWorkflowRecord | null> {
  const dbClient = input.dbClient ?? db;
  const [row] = await dbClient
    .select()
    .from(schema.visualWorkflows)
    .where(
      and(
        eq(schema.visualWorkflows.id, input.visualWorkflowId),
        eq(schema.visualWorkflows.status, "active"),
      ),
    )
    .limit(1);
  const workflow = row ? mapVisualWorkflowRow(row) : null;
  if (!workflow?.publishedDefinition || workflow.publishedVersion === null) {
    return null;
  }
  return {
    ...workflow,
    definition: workflow.publishedDefinition,
    definitionVersion: workflow.publishedVersion,
  };
}

export async function listDueScheduledVisualWorkflows(input: {
  now?: Date;
  limit?: number;
  organizationId?: string;
  dbClient?: DatabaseClient;
}): Promise<VisualWorkflowRecord[]> {
  const dbClient = input.dbClient ?? db;
  const now = input.now ?? new Date();
  const limit = input.limit ?? 100;

  const rows = await dbClient
    .select()
    .from(schema.visualWorkflows)
    .where(
      and(
        eq(schema.visualWorkflows.status, "active"),
        isNotNull(schema.visualWorkflows.nextRunAt),
        lte(schema.visualWorkflows.nextRunAt, now),
        ...(input.organizationId
          ? [eq(schema.visualWorkflows.organizationId, input.organizationId)]
          : []),
      ),
    )
    .orderBy(asc(schema.visualWorkflows.nextRunAt), asc(schema.visualWorkflows.id))
    .limit(limit);

  return rows
    .map((row) => mapVisualWorkflowRow(row))
    .filter((row): row is VisualWorkflowRecord => row !== null)
    .filter((workflow) => workflow.publishedDefinition !== null)
    .map((workflow) => ({
      ...workflow,
      definition: workflow.publishedDefinition!,
      definitionVersion: workflow.publishedVersion!,
    }))
    .filter((workflow) => {
      const trigger = workflow.definition.nodes.find((node) => node.type === "trigger.scheduled");
      return Boolean(trigger);
    });
}

export async function advanceVisualWorkflowNextRun(input: {
  visualWorkflowId: string;
  organizationId: string;
  completedAt?: Date;
  dbClient?: DatabaseClient;
}) {
  const dbClient = input.dbClient ?? db;
  const workflow = await getVisualWorkflowById({
    visualWorkflowId: input.visualWorkflowId,
    organizationId: input.organizationId,
    dbClient,
  });
  if (!workflow) {
    return;
  }

  const nextRunAt = resolveNextRunAtForVisualWorkflow(
    { status: workflow.status, definition: workflow.publishedDefinition ?? workflow.definition },
    input.completedAt ?? new Date(),
  );

  await dbClient
    .update(schema.visualWorkflows)
    .set({
      nextRunAt,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(schema.visualWorkflows.id, input.visualWorkflowId),
        eq(schema.visualWorkflows.organizationId, input.organizationId),
      ),
    );
}

export async function publishVisualWorkflow(input: {
  organizationId: string;
  visualWorkflowId: string;
  expectedRevision: number;
}): Promise<
  Result<
    VisualWorkflowRecord,
    VisualWorkflowValidationError | { code: "visual_workflow_not_found" }
  >
> {
  return db.transaction(async (tx) => {
    const existing = await getVisualWorkflowById({ ...input, dbClient: tx });
    if (!existing || existing.status === "archived")
      return err({ code: "visual_workflow_not_found" as const });
    if (existing.revision !== input.expectedRevision)
      return err({
        code: "version_conflict" as const,
        message: "Workflow changed. Reload before publishing.",
      });
    const validation = validateVisualWorkflowPayload({
      name: existing.name,
      definition: existing.definition,
    });
    if (isErr(validation)) return validation;
    const subworkflowIssues = await validateSubworkflowCalls({
      definition: validation.value,
      workflowId: existing.id,
      resolveVersion: ({ workflowId, version }) =>
        resolvePublishedSubworkflowVersion({
          dbClient: tx,
          organizationId: input.organizationId,
          workflowId,
          version,
        }),
    });
    if (subworkflowIssues.length > 0) {
      return err({ code: "invalid_graph" as const, issues: subworkflowIssues });
    }
    const trigger = isReusableManualWorkflow(validation.value)
      ? ({ ok: true } as const)
      : validateActiveVisualWorkflowTrigger(validation.value);
    if (!trigger.ok)
      return err({ code: "invalid_active_trigger" as const, message: trigger.message });
    const version = existing.definitionVersion;
    const scheduling = resolveWorkflowSchedulingMetadata({
      workflowId: existing.id,
      status: "active",
      definition: validation.value,
    });
    const [row] = await tx
      .update(schema.visualWorkflows)
      .set({
        publishedDefinition: validation.value,
        publishedVersion: version,
        status: "active",
        revision: existing.revision + 1,
        ...scheduling,
      })
      .where(
        and(
          eq(schema.visualWorkflows.id, existing.id),
          eq(schema.visualWorkflows.organizationId, input.organizationId),
          eq(schema.visualWorkflows.revision, input.expectedRevision),
        ),
      )
      .returning();
    if (!row)
      return err({
        code: "version_conflict" as const,
        message: "Workflow changed. Reload before publishing.",
      });
    await tx
      .insert(schema.visualWorkflowVersions)
      .values({
        workflowId: existing.id,
        organizationId: input.organizationId,
        version,
        definition: validation.value,
      })
      .onConflictDoNothing();
    return ok(mapVisualWorkflowRow(row)!);
  });
}

async function resolvePublishedSubworkflowVersion(input: {
  dbClient: DatabaseClient;
  organizationId: string;
  workflowId: string;
  version: number;
}): Promise<SubworkflowVersionResolution> {
  const [workflow] = await input.dbClient
    .select({ id: schema.visualWorkflows.id, status: schema.visualWorkflows.status })
    .from(schema.visualWorkflows)
    .where(
      and(
        eq(schema.visualWorkflows.id, input.workflowId),
        eq(schema.visualWorkflows.organizationId, input.organizationId),
      ),
    )
    .limit(1);

  if (!workflow || workflow.status === "archived") {
    return { status: "workflow_missing" };
  }

  const [publishedVersion] = await input.dbClient
    .select({ definition: schema.visualWorkflowVersions.definition })
    .from(schema.visualWorkflowVersions)
    .where(
      and(
        eq(schema.visualWorkflowVersions.workflowId, input.workflowId),
        eq(schema.visualWorkflowVersions.organizationId, input.organizationId),
        eq(schema.visualWorkflowVersions.version, input.version),
      ),
    )
    .limit(1);

  if (!publishedVersion) {
    return { status: "version_missing" };
  }

  try {
    return {
      status: "found",
      workflowId: input.workflowId,
      version: input.version,
      definition: parseVisualWorkflowV3Definition(publishedVersion.definition),
    };
  } catch {
    return { status: "invalid_version" };
  }
}
