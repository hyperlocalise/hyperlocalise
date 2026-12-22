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

import type {
  GoSvcIssueSheetColumn,
  GoSvcIssueSheetTemplateConfig,
  IssueBulkActionBody,
} from "@/lib/go-svc/go-svc-client.types";
import { isErr } from "@/lib/primitives/result/results";
import { safeJsonParse } from "@/lib/primitives/safeJsonParse/safeJsonParse";

import { resolveProject } from "./workspace-resolvers";
import { projectField } from "./workspace-tool-fields";
import {
  CHANGE_TOOL,
  CREATE_TOOL,
  invalidInput,
  nothingToChange,
  READ_TOOL,
  registerWorkspaceTool,
  WorkspaceToolError,
  type WorkspaceToolRegistry,
} from "./workspace-tool";

const ISSUE_TYPES = [
  "general_question",
  "translation_mistake",
  "context_request",
  "source_mistake",
  "glossary_violation",
  "qa_failure",
] as const;

const systemFields = [
  "title",
  "description",
  "status",
  "issue_type",
  "target_locale",
  "source_path",
  "segment_id",
  "external_ref",
  "link_url",
  "assignee",
] as const;

const mappingTargetSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("system"), field: z.enum(systemFields) }),
  z.object({ kind: z.literal("column"), columnId: z.string().min(1).max(128) }),
  z.object({
    kind: z.literal("create"),
    key: z
      .string()
      .max(64)
      .regex(/^[a-z][a-z0-9_]*$/),
    label: z.string().min(1).max(120),
    type: z.enum(["text", "long_text", "select"]),
  }),
  z.object({ kind: z.literal("skip") }),
]);

const mappingSchema = z
  .array(z.object({ csvHeader: z.string().min(1).max(256), target: mappingTargetSchema }))
  .min(1)
  .max(200);

const columnIdField = z.string().trim().min(1).max(128).describe("The column's ID.");
const optionsField = z.array(z.string().trim().min(1).max(200)).min(1).max(200);

type ColumnOption = { id: string; label: string; color?: string };

/** Keeps an existing choice's ID, so issues that already use it still show it. */
function columnOptions(labels: string[], existing: ColumnOption[] = []): ColumnOption[] {
  return [...new Set(labels)].map(
    (label) => existing.find((option) => option.label === label) ?? { id: label, label },
  );
}

function columnOf(column: GoSvcIssueSheetColumn) {
  return {
    id: column.id,
    key: column.key,
    label: column.label,
    type: column.type,
    hidden: column.hidden,
    sortOrder: column.sortOrder,
    options: column.config?.options?.map(({ id, label }) => ({ id, label })) ?? [],
  };
}

function templatesOf(config: GoSvcIssueSheetTemplateConfig) {
  return {
    defaultTemplate: config.defaultTemplateKey,
    assignees: Object.fromEntries(
      config.assigneeByTemplate.map(({ templateKey, userId }) => [templateKey, userId]),
    ),
    unassignable: config.assigneeByTemplate
      .filter(({ assignable }) => !assignable)
      .map(({ templateKey }) => templateKey),
  };
}

export function registerIssueBoardMcpTools(registry: WorkspaceToolRegistry) {
  registerWorkspaceTool(
    registry,
    "issue_columns",
    {
      title: "List issue columns",
      description: "List the columns of a project's issue board, custom ones included.",
      annotations: READ_TOOL,
      input: z.object({ project: projectField }),
    },
    async ({ project }, context) => {
      const { client, org, signal } = context;
      const { id } = await resolveProject(context, project);
      const { columns } = await client.issueSheet.columns.list(org, id, { signal });
      return { columns: columns.map(columnOf) };
    },
  );

  registerWorkspaceTool(
    registry,
    "create_issue_column",
    {
      title: "Create an issue column",
      description:
        "Add a custom column to a project's issue board. Confirm its name and type with the user first.",
      annotations: CREATE_TOOL,
      input: z.object({
        project: projectField,
        key: z.string().trim().min(1).max(64).describe("A stable key, such as release."),
        label: z.string().trim().min(1).max(200).describe("The heading people see."),
        type: z.enum(["text", "long_text", "select", "user", "enrichment"]),
        options: optionsField.optional().describe("The choices of a select column."),
        hidden: z.boolean().optional().describe("Create the column hidden."),
      }),
    },
    async ({ project, options, ...body }, context) => {
      if (options && body.type !== "select") {
        throw invalidInput("Only a select column takes options.");
      }
      const { client, org, signal } = context;
      const { id } = await resolveProject(context, project);
      const { column } = await client.issueSheet.columns.create(
        org,
        id,
        { ...body, ...(options ? { config: { options: columnOptions(options) } } : {}) },
        { signal },
      );
      return { column: columnOf(column) };
    },
  );

  registerWorkspaceTool(
    registry,
    "update_issue_column",
    {
      title: "Update an issue column",
      description:
        "Rename, show or hide a column of a project's issue board, replace a select column's choices, or set the order of the columns. Confirm with the user first.",
      annotations: CHANGE_TOOL,
      input: z.object({
        project: projectField,
        id: columnIdField.optional().describe("The column to change."),
        label: z.string().trim().min(1).max(200).optional(),
        hidden: z.boolean().optional().describe("True hides the column."),
        options: optionsField
          .optional()
          .describe("The whole new list of a select column's choices."),
        order: z
          .array(columnIdField)
          .min(1)
          .max(200)
          .optional()
          .describe("Column IDs in their new order."),
      }),
    },
    async ({ project, id: columnId, label, hidden, options, order }, context) => {
      const hasChange = label !== undefined || hidden !== undefined || options !== undefined;
      if (!hasChange && !order) throw nothingToChange();
      if (hasChange && !columnId) throw invalidInput("Pass the ID of the column to change.");
      const { client, org, signal } = context;
      const { id } = await resolveProject(context, project);
      const { columns } = client.issueSheet;
      if (columnId && hasChange) {
        let config: { options: ColumnOption[] } | undefined;
        if (options) {
          const current = (await columns.list(org, id, { signal })).columns.find(
            (column) => column.id === columnId,
          );
          if (!current) {
            throw new WorkspaceToolError(
              "issue_column_not_found",
              "Column not found. Run issue_columns to see them.",
            );
          }
          if (current.type !== "select") {
            throw invalidInput("Only a select column takes options.");
          }
          config = { ...current.config, options: columnOptions(options, current.config?.options) };
        }
        await columns.update(
          org,
          id,
          columnId,
          {
            ...(label === undefined ? {} : { label }),
            ...(hidden === undefined ? {} : { hidden }),
            ...(config ? { config } : {}),
          },
          { signal },
        );
      }
      const result = order
        ? await columns.reorder(org, id, order, { signal })
        : await columns.list(org, id, { signal });
      return { columns: result.columns.map(columnOf) };
    },
  );

  registerWorkspaceTool(
    registry,
    "delete_issue_column",
    {
      title: "Delete an issue column",
      description:
        "Delete a custom column and its values from a project's issue board. Built-in columns cannot be deleted. Confirm with the user first.",
      annotations: CHANGE_TOOL,
      input: z.object({ project: projectField, id: columnIdField }),
    },
    async ({ project, id: columnId }, context) => {
      const { client, org, signal } = context;
      const { id } = await resolveProject(context, project);
      await client.issueSheet.columns.delete(org, id, columnId, { signal });
      return { deleted: true, id: columnId };
    },
  );

  registerWorkspaceTool(
    registry,
    "issue_templates",
    {
      title: "Read issue templates",
      description:
        "Read a project's default issue template and who each template assigns issues to.",
      annotations: READ_TOOL,
      input: z.object({ project: projectField }),
    },
    async ({ project }, context) => {
      const { client, org, signal } = context;
      const { id } = await resolveProject(context, project);
      const { templateConfig } = await client.issueSheet.templateConfig.get(org, id, { signal });
      return templatesOf(templateConfig);
    },
  );

  registerWorkspaceTool(
    registry,
    "update_issue_templates",
    {
      title: "Update issue templates",
      description:
        "Set a project's default issue template, or who each template assigns issues to. A field left out stays as it is. `assignees` replaces the whole list, so read issue_templates first. A change is refused while a saved assignee can no longer be assigned (`unassignable`); pass `assignees` without them. Confirm with the user first.",
      annotations: CHANGE_TOOL,
      input: z.object({
        project: projectField,
        defaultTemplate: z
          .string()
          .trim()
          .min(1)
          .max(128)
          .nullable()
          .optional()
          .describe("A template key, or null for no default."),
        assignees: z
          .record(z.string(), z.string())
          .optional()
          .describe("Template keys and the user ID each one assigns to."),
      }),
    },
    async ({ project, defaultTemplate, assignees }, context) => {
      if (defaultTemplate === undefined && assignees === undefined) throw nothingToChange();
      const { client, org, signal } = context;
      const { id } = await resolveProject(context, project);
      const current = await client.issueSheet.templateConfig.get(org, id, { signal });
      const saved = templatesOf(current.templateConfig);
      // go-svc replaces the whole configuration, so send what stays too.
      const { templateConfig } = await client.issueSheet.templateConfig.update(
        org,
        id,
        {
          defaultTemplateKey:
            defaultTemplate === undefined ? saved.defaultTemplate : defaultTemplate,
          assigneeByTemplate: assignees ?? saved.assignees,
        },
        { signal },
      );
      return templatesOf(templateConfig);
    },
  );

  registerWorkspaceTool(
    registry,
    "bulk_queries",
    {
      title: "Change many issues at once",
      description:
        "Assign or unassign up to 100 issues of a project, or set their status, priority or type. Confirm the issues and the change with the user first.",
      annotations: CHANGE_TOOL,
      input: z.object({
        project: projectField,
        ids: z
          .array(z.string().trim().min(1).max(128))
          .min(1)
          .max(100)
          .describe("Issue IDs, from list_issues."),
        action: z.enum(["assign", "unassign", "set_status", "set_priority", "set_issue_type"]),
        assignee: z
          .string()
          .trim()
          .min(1)
          .max(128)
          .optional()
          .describe("For assign: a user ID from list_project_members."),
        status: z.enum(["open", "in_progress", "resolved", "wont_fix"]).optional(),
        priority: z.enum(["P0", "P1", "P2"]).optional(),
        issueType: z.enum(ISSUE_TYPES).optional(),
      }),
    },
    async ({ project, ids, action, assignee, status, priority, issueType }, context) => {
      const { client, org, signal } = context;
      const change = bulkChange({ action, assignee, status, priority, issueType });
      const { id: projectId } = await resolveProject(context, project);
      const { bulkAction } = await client.issueSheet.bulkActions(
        org,
        { ...change, issues: ids.map((issueId) => ({ issueId, projectId })) },
        { signal },
      );
      return {
        requested: bulkAction.requested,
        succeeded: bulkAction.succeeded,
        unchanged: bulkAction.unchanged,
        failed: bulkAction.failed,
        failures: bulkAction.results.flatMap(({ issueId, outcome, error }) =>
          outcome === "failed" ? [{ issueId, error: error?.code, message: error?.message }] : [],
        ),
      };
    },
  );

  registerWorkspaceTool(
    registry,
    "import_queries",
    {
      title: "Import issues from CSV",
      description:
        "Create issues in a project from CSV text. Run it with `dryRun` first, then confirm the counts with the user before the real import.",
      annotations: CREATE_TOOL,
      input: z.object({
        project: projectField,
        content: z.string().min(1).describe("The CSV text, with a header row."),
        mapping: z
          .string()
          .min(1)
          .describe(
            `What each CSV column becomes, as a JSON array of {"csvHeader", "target"}. A target is {"kind":"system","field"} with field one of ${systemFields.join(", ")}; {"kind":"column","columnId"}; {"kind":"create","key","label","type"} with type text, long_text or select; or {"kind":"skip"}.`,
          ),
        dryRun: z.boolean().optional().describe("Report the result without creating anything."),
      }),
    },
    async ({ project, content, mapping, dryRun }, context) => {
      const { client, org, signal } = context;
      const parsed = parseMapping(mapping);
      const { id } = await resolveProject(context, project);
      const { import: result } = await client.issueSheet.importCsv(
        org,
        id,
        { content, mapping: parsed, dryRun: dryRun ?? false },
        { signal },
      );
      return {
        dryRun: result.dryRun,
        totalRows: result.totalRows,
        created: result.created,
        skippedDuplicates: result.skippedDuplicates,
        skippedInvalid: result.skippedInvalid,
        warnings: result.warnings,
        errors: result.errors,
        columnsCreated: result.columnsCreated,
      };
    },
  );
}

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

function bulkChange(input: {
  action: IssueBulkActionBody["action"];
  assignee?: string;
  status?: string;
  priority?: string;
  issueType?: string;
}): DistributiveOmit<IssueBulkActionBody, "issues"> {
  const need = (value: string | undefined, field: string) => {
    if (!value) throw invalidInput(`${input.action} needs ${field}.`);
    return value;
  };
  switch (input.action) {
    case "assign":
      return { action: "assign", assigneeUserId: need(input.assignee, "assignee") };
    case "unassign":
      return { action: "unassign" };
    case "set_status":
      return { action: "set_status", status: need(input.status, "status") };
    case "set_priority":
      return { action: "set_priority", priority: need(input.priority, "priority") };
    case "set_issue_type":
      return { action: "set_issue_type", issueType: need(input.issueType, "issueType") };
  }
}

function parseMapping(mapping: string) {
  const json = safeJsonParse(mapping);
  if (isErr(json)) throw invalidInput("mapping is not valid JSON.");
  const parsed = mappingSchema.safeParse(json.value);
  if (!parsed.success) {
    throw invalidInput(
      "mapping must be a JSON array of csvHeader and target pairs. See the field's description.",
    );
  }
  return parsed.data;
}
