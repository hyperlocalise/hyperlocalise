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

import type { MemoryEntry, MemoryRecord } from "@/lib/go-svc/go-svc-client.types";

import { everyPage, resolveMemory, resolveProject } from "./workspace-resolvers";
import { localeField, projectField, savedTextField } from "./workspace-tool-fields";
import {
  CHANGE_TOOL,
  invalidInput,
  isGoSvcStatus,
  nothingToChange,
  READ_TOOL,
  registerWorkspaceTool,
  WorkspaceToolError,
  type WorkspaceToolContext,
  type WorkspaceToolRegistry,
} from "./workspace-tool";

const DEFAULT_PAGE_SIZE = 50;

const memoryField = z
  .string()
  .trim()
  .min(1)
  .max(256)
  .describe("The translation memory: its ID or exact name (case-insensitive).");

const entryIdField = z
  .string()
  .trim()
  .min(1)
  .max(128)
  .describe("The entry's ID, from a concordance match.");

function memoryOf(memory: MemoryRecord) {
  return {
    id: memory.id,
    name: memory.name,
    description: memory.description,
    source: memory.source,
    segmentCount: typeof memory.segmentCount === "number" ? memory.segmentCount : null,
    projectCount: typeof memory.projectCount === "number" ? memory.projectCount : null,
    updatedAt: memory.updatedAt,
  };
}

function entryOf(entry: MemoryEntry) {
  return {
    id: entry.id,
    sourceLocale: entry.sourceLocale,
    targetLocale: entry.targetLocale,
    sourceText: entry.sourceText,
    targetText: entry.targetText,
    matchScore: entry.matchScore ?? null,
    reviewStatus: entry.reviewStatus ?? null,
    version: entry.version,
    updatedAt: entry.updatedAt,
  };
}

async function readEntry(
  { client, org, signal }: WorkspaceToolContext,
  memoryId: string,
  entryId: string,
) {
  try {
    return (await client.memory.entries.get(org, memoryId, entryId, { signal })).memoryEntry;
  } catch (error) {
    if (isGoSvcStatus(error, 404)) {
      throw new WorkspaceToolError(
        "memory_entry_not_found",
        "That entry is not in this translation memory.",
      );
    }
    throw error;
  }
}

export function registerTranslationMemoryMcpTools(registry: WorkspaceToolRegistry) {
  registerWorkspaceTool(
    registry,
    "translation_memories",
    {
      title: "List translation memories",
      description:
        "List the workspace's translation memories, with how many entries each holds and how many projects use it. To look up one source text, use concordance.",
      annotations: READ_TOOL,
      input: z.object({
        limit: z.int().min(1).max(100).optional().describe("Memories to list (default 50)."),
        offset: z.int().min(0).optional().describe("Memories to skip."),
      }),
    },
    async ({ limit = DEFAULT_PAGE_SIZE, offset = 0 }, { client, hiddenFromAi, org, signal }) => {
      const hidden = await hiddenFromAi.memories();
      if (hidden.size > 0) {
        // go-svc pages and counts them all, so the pages are cut here.
        const every = await everyPage(async (page) => {
          const answer = await client.memory.list(org, page, { signal });
          return { rows: answer.memories, total: answer.total };
        });
        const readable = every.filter(({ id }) => !hidden.has(id));
        return {
          translationMemories: readable.slice(offset, offset + limit).map(memoryOf),
          total: readable.length,
        };
      }
      const { memories, total } = await client.memory.list(org, { limit, offset }, { signal });
      return { translationMemories: memories.map(memoryOf), total };
    },
  );

  registerWorkspaceTool(
    registry,
    "translation_memory",
    {
      title: "Read a translation memory",
      description:
        "One translation memory and its entries. Pass `search` to find entries, or `entry` to read one.",
      annotations: READ_TOOL,
      input: z.object({
        id: memoryField,
        entry: z.string().trim().min(1).max(256).optional().describe("Read only this entry."),
        search: z
          .string()
          .trim()
          .min(1)
          .max(200)
          .optional()
          .describe("Only entries matching this text."),
        limit: z.int().min(1).max(100).optional().describe("Entries to list (default 50)."),
        offset: z.int().min(0).optional().describe("Entries to skip."),
      }),
    },
    async ({ id, entry, search, limit, offset }, context) => {
      const { client, org, signal } = context;
      const memory = await resolveMemory(context, id);
      if (entry) {
        const found = await readEntry(context, memory.id, entry);
        return { translationMemory: memoryOf(memory), entries: [entryOf(found)], totalEntries: 1 };
      }
      const { memoryEntries, total } = await client.memory.entries.list(
        org,
        memory.id,
        { search, limit: limit ?? DEFAULT_PAGE_SIZE, offset },
        { signal },
      );
      return {
        translationMemory: memoryOf(memory),
        entries: memoryEntries.map(entryOf),
        totalEntries: total,
      };
    },
  );

  registerWorkspaceTool(
    registry,
    "update_translation_memory_entry",
    {
      title: "Update a translation memory entry",
      description:
        "Correct an entry in a native translation memory: its text, locales, match score or review status. Memories synced from another TMS are read-only.",
      annotations: CHANGE_TOOL,
      input: z.object({
        memory: memoryField,
        entry: z.string().trim().min(1).max(256).describe("The entry's ID."),
        sourceLocale: localeField.optional(),
        targetLocale: localeField.optional(),
        sourceText: savedTextField.optional(),
        targetText: savedTextField.optional(),
        matchScore: z.int().min(0).max(100).optional(),
        reviewStatus: z.enum(["approved", "pending", "rejected"]).optional(),
      }),
    },
    async ({ memory: ref, entry: entryId, ...fields }, context) => {
      if (Object.values(fields).every((value) => value === undefined)) throw nothingToChange();
      const { client, org, signal } = context;
      const memory = await resolveMemory(context, ref);
      if (memory.source !== "native") {
        throw invalidInput("This translation memory is synced from another TMS. Edit it there.");
      }
      const current = await readEntry(context, memory.id, entryId);
      const changes = Object.fromEntries(
        Object.entries(fields).filter(
          ([field, value]) => value !== undefined && value !== current[field],
        ),
      );
      const changed = Object.keys(changes);
      if (changed.length === 0) {
        return { translationMemory: memoryOf(memory), entry: entryOf(current), changed };
      }
      const { memoryEntry } = await client.memory.entries.update(
        org,
        memory.id,
        entryId,
        { ...changes, expectedVersion: current.version },
        { signal },
      );
      return { translationMemory: memoryOf(memory), entry: entryOf(memoryEntry), changed };
    },
  );

  registerWorkspaceTool(
    registry,
    "get_tm_segment",
    {
      title: "Read the entry behind a match",
      description:
        "Read the translation memory entry behind a concordance match: its source and its text in each locale, with the version update_tm_segment needs.",
      annotations: READ_TOOL,
      input: z.object({ project: projectField, entryId: entryIdField }),
    },
    async ({ project, entryId }, context) => {
      const { client, org, signal } = context;
      const { id } = await resolveProject(context, project);
      const { tmSegment } = await client.cat.tmSegment(org, id, entryId, { signal });
      return { source: tmSegment.source, records: tmSegment.records };
    },
  );

  registerWorkspaceTool(
    registry,
    "update_tm_segment",
    {
      title: "Update the entry behind a match",
      description:
        "Save new source and locale texts on the translation memory entry behind a concordance match. Read it with get_tm_segment first and send back each record's version. Confirm the texts with the user first.",
      annotations: CHANGE_TOOL,
      input: z.object({
        project: projectField,
        entryId: entryIdField,
        sourceText: savedTextField.describe("The source text to save."),
        records: z
          .array(
            z.object({
              id: z.string().trim().min(1).max(128),
              text: z.string().max(100_000),
              expectedVersion: z.int().describe("The version the record was read at."),
            }),
          )
          .min(1)
          .max(50)
          .describe("The locale records to save."),
      }),
    },
    async ({ project, entryId, sourceText, records }, context) => {
      const { client, org, signal } = context;
      const { id } = await resolveProject(context, project);
      const { tmSegment } = await client.cat.updateTmSegment(
        org,
        id,
        entryId,
        { sourceText, records },
        { signal },
      );
      return { source: tmSegment.source, records: tmSegment.records };
    },
  );

  registerWorkspaceTool(
    registry,
    "delete_tm_segment_record",
    {
      title: "Delete a match's locale",
      description:
        "Delete one locale from the translation memory entry behind a concordance match. The source cannot be deleted. Confirm with the user first.",
      annotations: CHANGE_TOOL,
      input: z.object({
        project: projectField,
        entryId: entryIdField,
        recordId: z.string().trim().min(1).max(128).describe("The locale record to delete."),
      }),
    },
    async ({ project, entryId, recordId }, context) => {
      const { client, org, signal } = context;
      const { id } = await resolveProject(context, project);
      await client.cat.deleteTmSegmentRecord(org, id, entryId, recordId, { signal });
      return { deleted: true, recordId };
    },
  );
}
