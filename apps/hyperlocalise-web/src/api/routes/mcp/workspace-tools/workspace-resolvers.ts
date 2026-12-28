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
import { AI_DISABLED_CODE } from "@/lib/ai/ai-policy";
import type { GuidelineDocument } from "@/lib/go-svc/go-svc-guidelines-api";
import type {
  DictionaryRecord,
  GlossaryRecord,
  MemoryRecord,
  ProjectRecord,
} from "@/lib/go-svc/go-svc-client.types";
import { mapWithConcurrency } from "@/lib/primitives/map-with-concurrency/map-with-concurrency";

import {
  BULK_CONCURRENCY,
  invalidInput,
  isGoSvcStatus,
  WorkspaceToolError,
} from "./workspace-tool";
import type { WorkspaceToolContext } from "./workspace-tool";

/** People name things by ID or by name. An ID that is not one answers 400 or 404. */
async function orNull<T>(read: Promise<T>): Promise<T | null> {
  try {
    return await read;
  } catch (error) {
    if (isGoSvcStatus(error, 400, 404)) return null;
    throw error;
  }
}

/** The one record with this name. Two of the same name need an ID, so a write never guesses. */
function byName<T extends { name: string }>(records: T[], ref: string, kind: string): T | null {
  const key = ref.trim().toLowerCase();
  const matches = records.filter((record) => record.name.trim().toLowerCase() === key);
  if (matches.length > 1) {
    throw invalidInput(`More than one ${kind} has that name. Pass its ID instead.`);
  }
  return matches[0] ?? null;
}

/** go-svc's largest page for automations, dictionaries, glossaries and memories. */
const PAGE_SIZE = 100;

/** Reads a whole list, so a name on a later page is found and two of one name are noticed. */
export async function everyPage<T>(
  read: (page: { limit: number; offset: number }) => Promise<{ rows: T[]; total?: number }>,
): Promise<T[]> {
  const all: T[] = [];
  while (true) {
    const { rows, total } = await read({ limit: PAGE_SIZE, offset: all.length });
    all.push(...rows);
    // A list without a total ends at its first page that is not full.
    const done = total === undefined ? rows.length < PAGE_SIZE : all.length >= total;
    if (rows.length === 0 || done) return all;
  }
}

/** Refuses what belongs to a project that AI is switched off for. */
export async function requireProjectForAi(
  { hiddenFromAi }: WorkspaceToolContext,
  projectId: string | null | undefined,
) {
  if (projectId && (await hiddenFromAi.projects()).has(projectId)) {
    throw new WorkspaceToolError(AI_DISABLED_CODE, "AI is switched off for this project.");
  }
}

/** A native project the caller can open. A project synced from another TMS is not found. */
export async function resolveProject(
  context: WorkspaceToolContext,
  ref: string,
): Promise<ProjectRecord> {
  const { client, org, signal } = context;
  const direct = await orNull(client.project.get(org, ref, { signal }));
  let project = direct?.project ?? null;
  if (!project) {
    const { projects } = await client.project.list(org, { signal });
    const native = projects.filter((record) => record.source === "native");
    const key = ref.toLowerCase();
    project =
      native.find((record) => record.identifier?.toLowerCase() === key) ??
      byName(native, ref, "project");
  }
  if (!project || project.source !== "native") {
    throw new WorkspaceToolError(
      "project_not_found",
      "Project not found or inaccessible. Run list_projects to see the projects you can use.",
    );
  }
  await requireProjectForAi(context, project.id);
  return project;
}

export function resolveProjects(context: WorkspaceToolContext, refs: string[] = []) {
  return mapWithConcurrency(refs, BULK_CONCURRENCY, (ref) => resolveProject(context, ref));
}

export async function resolveGlossary(
  { client, hiddenFromAi, org, signal }: WorkspaceToolContext,
  ref: string,
): Promise<GlossaryRecord> {
  const direct = await orNull(client.glossary.get(org, ref, { signal }));
  let glossary = direct?.glossary ?? null;
  if (!glossary) {
    const glossaries = await everyPage(async (page) => {
      const answer = await client.glossary.list(
        org,
        { search: ref, source: "native", ...page },
        { signal },
      );
      return { rows: answer.glossaries, total: answer.total };
    });
    glossary = byName(glossaries, ref, "glossary");
  }
  if (
    !glossary ||
    glossary.source !== "native" ||
    (await hiddenFromAi.glossaries()).has(glossary.id)
  ) {
    throw new WorkspaceToolError(
      "glossary_not_found",
      "Glossary not found, inaccessible, or synced from another TMS. Run list_glossaries to see glossaries.",
    );
  }
  return glossary;
}

export async function resolveMemory(
  { client, hiddenFromAi, org, signal }: WorkspaceToolContext,
  ref: string,
): Promise<MemoryRecord> {
  const direct = await orNull(client.memory.get(org, ref, { signal }));
  let memory = direct?.memory ?? null;
  if (!memory) {
    const memories = await everyPage(async (page) => {
      const answer = await client.memory.list(org, page, { signal });
      return { rows: answer.memories, total: answer.total };
    });
    memory = byName(memories, ref, "translation memory");
  }
  if (!memory || (await hiddenFromAi.memories()).has(memory.id)) {
    throw new WorkspaceToolError(
      "memory_not_found",
      "Translation memory not found. Run translation_memories to see them.",
    );
  }
  return memory;
}

export async function resolveDictionary(
  { client, hiddenFromAi, org, signal }: WorkspaceToolContext,
  ref: string,
): Promise<DictionaryRecord> {
  const direct = await orNull(client.dictionary.get(org, ref, { signal }));
  let dictionary = direct?.dictionary ?? null;
  if (!dictionary) {
    const dictionaries = await everyPage(async (page) => {
      const answer = await client.dictionary.list(org, page, { signal });
      return { rows: answer.dictionaries, total: answer.total };
    });
    dictionary = byName(dictionaries, ref, "dictionary");
  }
  if (!dictionary || (await hiddenFromAi.dictionaries()).has(dictionary.id)) {
    throw new WorkspaceToolError(
      "dictionary_not_found",
      "Dictionary not found. Run dictionaries to see them.",
    );
  }
  return dictionary;
}

export async function resolveGuideline(
  { client, hiddenFromAi, org, signal }: WorkspaceToolContext,
  ref: string,
): Promise<GuidelineDocument> {
  const direct = await orNull(client.guidelines.getDocument(org, ref, undefined, { signal }));
  let found: { id: string } | null = direct;
  if (!found) {
    const documents = await client.guidelines.listDocuments(org, undefined, { signal });
    found = byName(
      documents.map((document) => ({ id: document.id, name: document.title })),
      ref,
      "guideline",
    );
  }
  if (!found || (await hiddenFromAi.guidelines()).has(found.id)) {
    throw new WorkspaceToolError(
      "guideline_not_found",
      "Guideline not found. Run guidelines to see them.",
    );
  }
  return direct ?? client.guidelines.getDocument(org, found.id, undefined, { signal });
}

/** Attaches and detaches projects one at a time, skipping those already as asked. */
export async function changeProjects<T extends { projectId: string }>(
  context: WorkspaceToolContext,
  input: {
    current: T[];
    add?: string[];
    remove?: string[];
    attach: (projectId: string) => Promise<{ projects: T[] }>;
    detach: (projectId: string) => Promise<void>;
  },
): Promise<{ projects: T[]; changed: boolean }> {
  let projects = input.current;
  let changed = false;
  // Resolve every project first, so a wrong name changes nothing.
  const add = await resolveProjects(context, input.add);
  const remove = await resolveProjects(context, input.remove);
  for (const { id } of add) {
    if (projects.some((row) => row.projectId === id)) continue;
    projects = (await input.attach(id)).projects;
    changed = true;
  }
  for (const { id } of remove) {
    if (!projects.some((row) => row.projectId === id)) continue;
    await input.detach(id);
    projects = projects.filter((row) => row.projectId !== id);
    changed = true;
  }
  return { projects, changed };
}
