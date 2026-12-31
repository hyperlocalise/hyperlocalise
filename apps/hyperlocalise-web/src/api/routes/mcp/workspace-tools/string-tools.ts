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

import { mapWithConcurrency } from "@/lib/primitives/map-with-concurrency/map-with-concurrency";

import { resolveProject } from "./workspace-resolvers";
import {
  localeField,
  projectField,
  sourcePathField,
  stringIdField,
  stringIdsField,
  savedTextField,
} from "./workspace-tool-fields";
import {
  BULK_CONCURRENCY,
  CHANGE_ONCE_TOOL,
  CHANGE_TOOL,
  describeToolFailure,
  invalidInput,
  READ_TOOL,
  registerWorkspaceTool,
  type WorkspaceToolRegistry,
} from "./workspace-tool";

const tagsField = z
  .array(
    z
      .string()
      .trim()
      .regex(/^[A-Za-z0-9_-]{1,64}$/, "A tag has 1 to 64 letters, digits, _ or -."),
  )
  .max(20);

export function registerStringMcpTools(registry: WorkspaceToolRegistry) {
  registerWorkspaceTool(
    registry,
    "set_source_text",
    {
      title: "Change source text",
      description:
        "Change a string's source text. Approved translations may go back to review; set `keepApproved` for a small fix that does not change the meaning. The project must allow source editing. Confirm the exact text with the user first.",
      annotations: CHANGE_TOOL,
      input: z.object({
        project: projectField,
        sourcePath: sourcePathField,
        externalStringId: stringIdField,
        sourceText: savedTextField.describe("The new source text."),
        keepApproved: z
          .boolean()
          .optional()
          .describe("Keep approved translations approved (default false)."),
      }),
    },
    async ({ project, sourcePath, externalStringId, sourceText, keepApproved }, context) => {
      const { client, org, signal } = context;
      const { id } = await resolveProject(context, project);
      const { segment } = await client.cat.setSourceText(
        org,
        id,
        externalStringId,
        { sourcePath, externalStringId, sourceText, keepApproved: keepApproved ?? false },
        { signal },
      );
      return {
        segment: {
          externalStringId: segment.externalStringId,
          sourceText: segment.sourceText,
        },
      };
    },
  );

  registerWorkspaceTool(
    registry,
    "set_string_hidden",
    {
      title: "Hide or show strings",
      description:
        "Hide strings from translators, or show them again. Confirm the strings with the user first.",
      annotations: CHANGE_TOOL,
      input: z.object({
        project: projectField,
        sourcePath: sourcePathField,
        externalStringIds: stringIdsField,
        isHidden: z.boolean().describe("True hides the strings; false shows them."),
      }),
    },
    async ({ project, ...body }, context) => {
      const { client, org, signal } = context;
      const { id } = await resolveProject(context, project);
      const result = await client.cat.setHidden(org, id, body, { signal });
      return { updatedCount: result.updatedCount, isHidden: result.isHidden };
    },
  );

  registerWorkspaceTool(
    registry,
    "set_string_locked",
    {
      title: "Lock or unlock strings",
      description:
        "Lock strings in one locale so their translation cannot change, or unlock them. Confirm the strings with the user first.",
      annotations: CHANGE_TOOL,
      input: z.object({
        project: projectField,
        sourcePath: sourcePathField,
        targetLocale: localeField.describe("The locale to lock or unlock."),
        externalStringIds: stringIdsField,
        isLocked: z.boolean().describe("True locks the strings; false unlocks them."),
      }),
    },
    async ({ project, ...body }, context) => {
      const { client, org, signal } = context;
      const { id } = await resolveProject(context, project);
      const { contentEditorSegmentLock } = await client.cat.setLocked(org, id, body, { signal });
      return {
        updatedCount: contentEditorSegmentLock.updatedCount,
        isLocked: contentEditorSegmentLock.isLocked,
      };
    },
  );

  registerWorkspaceTool(
    registry,
    "set_string_tags",
    {
      title: "Tag strings",
      description:
        "Add tags to strings and remove tags from them. Other tags stay. Returns each string's tags after the change.",
      annotations: CHANGE_TOOL,
      input: z.object({
        project: projectField,
        sourcePath: sourcePathField,
        externalStringIds: stringIdsField,
        addTags: tagsField.optional().describe("Tags to add."),
        removeTags: tagsField.optional().describe("Tags to remove."),
      }),
    },
    async ({ project, addTags = [], removeTags = [], ...body }, context) => {
      if (addTags.length + removeTags.length === 0) {
        throw invalidInput("Pass at least one tag to add or remove.");
      }
      const { client, org, signal } = context;
      const { id } = await resolveProject(context, project);
      const { updatedCount, segments } = await client.cat.setTags(
        org,
        id,
        { ...body, addTags, removeTags },
        { signal },
      );
      return { updatedCount, segments };
    },
  );

  registerWorkspaceTool(
    registry,
    "set_string_max_length",
    {
      title: "Set a string's character limit",
      description:
        "Set how many characters a string's translations may have, or clear the limit with null.",
      annotations: CHANGE_TOOL,
      input: z.object({
        project: projectField,
        sourcePath: sourcePathField,
        externalStringId: stringIdField,
        maxLength: z
          .int()
          .min(1)
          .max(100_000)
          .nullable()
          .describe("Characters allowed, or null for no limit."),
      }),
    },
    async ({ project, ...body }, context) => {
      const { client, org, signal } = context;
      const { id } = await resolveProject(context, project);
      const { segment } = await client.cat.setMaxLength(org, id, body.externalStringId, body, {
        signal,
      });
      return {
        segment: {
          externalStringId: segment.externalStringId,
          maxLength: segment.maxLength ?? null,
        },
      };
    },
  );

  registerWorkspaceTool(
    registry,
    "bulk_update_status",
    {
      title: "Set the review status of translations",
      description:
        "Approve, reject or send back up to 50 translations in one locale without changing their text. Each string succeeds or fails alone; `failed` says why. Confirm the strings and the status with the user first.",
      annotations: CHANGE_TOOL,
      input: z.object({
        project: projectField,
        sourcePath: sourcePathField,
        targetLocale: localeField.describe("The locale whose translations to change."),
        externalStringIds: stringIdsField,
        status: z.enum(["needs_review", "approved", "rejected"]),
      }),
    },
    async ({ project, externalStringIds, ...body }, context) => {
      const { client, org, signal } = context;
      const { id } = await resolveProject(context, project);
      const results = await mapWithConcurrency(
        [...new Set(externalStringIds)],
        BULK_CONCURRENCY,
        async (externalStringId) => {
          try {
            await client.cat.updateStatus(org, id, { ...body, externalStringId }, { signal });
            return null;
          } catch (error) {
            const failure = describeToolFailure(error);
            return {
              externalStringId,
              error: failure?.code ?? "internal_error",
              message: failure?.message ?? "Something went wrong.",
            };
          }
        },
      );
      const failed = results.filter((result) => result !== null);
      return { updatedCount: results.length - failed.length, failed };
    },
  );

  registerWorkspaceTool(
    registry,
    "list_revisions",
    {
      title: "List a translation's versions",
      description:
        "List the saved versions of one translation, newest first. When `olderHidden` is true, there are older versions that the workspace's plan doesn't show: it shows `historyDays` days.",
      annotations: READ_TOOL,
      input: z.object({
        project: projectField,
        sourcePath: sourcePathField,
        targetLocale: localeField.describe("The locale whose history to read."),
        externalStringId: stringIdField,
        limit: z.int().min(1).max(100).optional().describe("Versions per page."),
        cursor: z.string().max(2048).optional().describe("The previous page's nextCursor."),
      }),
    },
    async ({ project, externalStringId, ...query }, context) => {
      const { client, org, signal } = context;
      const { id } = await resolveProject(context, project);
      const { revisions, nextCursor, historyDays, olderHidden } = await client.cat.segmentRevisions(
        org,
        id,
        externalStringId,
        query,
        { signal },
      );
      return {
        revisions: revisions.map((revision) => ({
          id: revision.id,
          text: revision.text,
          status: revision.status,
          isCurrent: revision.isCurrent,
          operationId: revision.operationId,
          author: revision.actor.displayName,
          createdAt: revision.createdAt,
        })),
        nextCursor,
        historyDays: historyDays ?? null,
        olderHidden: olderHidden ?? false,
      };
    },
  );

  registerWorkspaceTool(
    registry,
    "restore_revision",
    {
      title: "Restore a translation's version",
      description:
        "Replace a translation's current text with one of its saved versions, and send it back for review. Confirm the exact version with the user first.",
      annotations: CHANGE_ONCE_TOOL,
      input: z.object({
        project: projectField,
        sourcePath: sourcePathField,
        targetLocale: localeField.describe("The locale whose translation to restore."),
        externalStringId: stringIdField,
        revisionId: z.string().trim().min(1).max(128).describe("An ID from list_revisions."),
        expectedCurrentRevisionId: z
          .string()
          .trim()
          .min(1)
          .max(128)
          .optional()
          .describe("The current version's ID. The restore is refused if someone saved since."),
      }),
    },
    async ({ project, externalStringId, revisionId, ...body }, context) => {
      const { client, org, signal } = context;
      const { id } = await resolveProject(context, project);
      const result = await client.cat.restoreSegmentRevision(
        org,
        id,
        externalStringId,
        revisionId,
        body,
        { signal },
      );
      return { translation: { text: result.translation.text }, revisionId: result.revisionId };
    },
  );

  registerWorkspaceTool(
    registry,
    "undo_operation",
    {
      title: "Undo a multi-string change",
      description:
        "Undo every change of one multi-string operation, such as a grouped save or a replace. Strings changed or locked since, or whose source text waits for review, are skipped. Find the `operationId` with list_revisions, and pass the same sourcePath and targetLocale: someone who works on the project only through a job cannot undo without them. Confirm with the user first.",
      annotations: CHANGE_ONCE_TOOL,
      input: z.object({
        project: projectField,
        operationId: z.string().trim().min(1).max(200),
        sourcePath: sourcePathField.optional().describe("The file list_revisions read."),
        targetLocale: localeField.optional().describe("The locale list_revisions read."),
      }),
    },
    async ({ project, operationId, ...query }, context) => {
      const { client, org, signal } = context;
      const { id } = await resolveProject(context, project);
      const result = await client.cat.undoOperation(org, id, operationId, { query, signal });
      return {
        operationId: result.operationId,
        restoredCount: result.restoredCount,
        skippedChangedCount: result.skippedChangedCount,
        skippedLockedCount: result.skippedLockedCount,
        skippedSourceReviewCount: result.skippedSourceReviewCount,
      };
    },
  );

  registerWorkspaceTool(
    registry,
    "list_activity_logs",
    {
      title: "List string activity",
      description:
        "List what happened to a file's strings: approvals, edits, hides, locks and comments. Narrow it to one string or locale. When `olderHidden` is true, there are older entries that the workspace's plan doesn't show: it shows `historyDays` days.",
      annotations: READ_TOOL,
      input: z.object({
        project: projectField,
        sourcePath: sourcePathField,
        segmentId: z.uuid().optional().describe("Only this string's ID."),
        targetLocale: localeField.optional().describe("Only this locale."),
        limit: z.int().min(1).max(100).optional().describe("Entries per page (default 50)."),
        cursor: z.string().max(2048).optional().describe("The previous page's nextCursor."),
        since: z.iso
          .datetime({ offset: true })
          .optional()
          .describe("Only entries at or after this RFC 3339 time."),
      }),
    },
    async ({ project, limit, ...query }, context) => {
      const { client, org, signal } = context;
      const { id } = await resolveProject(context, project);
      const { activityLogs, nextCursor, historyDays, olderHidden } = await client.cat.activityLogs(
        org,
        id,
        { ...query, limit: limit ?? 50 },
        { signal },
      );
      return {
        activityLogs: (
          activityLogs as {
            id: string;
            eventType: string;
            createdAt: string;
            actor?: { displayName?: string };
          }[]
        ).map((entry) => ({
          id: entry.id,
          eventType: entry.eventType,
          createdAt: entry.createdAt,
          actor: entry.actor?.displayName ?? null,
        })),
        nextCursor: nextCursor ?? null,
        historyDays: historyDays ?? null,
        olderHidden: olderHidden ?? false,
      };
    },
  );

  registerWorkspaceTool(
    registry,
    "resolve_comment",
    {
      title: "Resolve a string comment",
      description:
        "Mark a comment thread on a string as resolved. Use list_translation_comments to find its ID.",
      annotations: CHANGE_TOOL,
      input: z.object({
        project: projectField,
        sourcePath: sourcePathField,
        comment: z.string().trim().min(1).max(256).describe("The comment's ID."),
      }),
    },
    async ({ project, sourcePath, comment: commentId }, context) => {
      const { client, org, signal } = context;
      const { id } = await resolveProject(context, project);
      const { comment } = await client.cat.resolveComment(
        org,
        id,
        commentId,
        { sourcePath },
        { signal },
      );
      return {
        comment: {
          id: comment.externalCommentId,
          type: comment.type,
          status: comment.status,
          text: comment.text,
          author: comment.author ?? null,
          locale: comment.locale,
        },
      };
    },
  );
}
