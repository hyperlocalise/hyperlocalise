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

import type { DictionaryRecord } from "@/lib/go-svc/go-svc-client.types";

import {
  changeProjects,
  everyPage,
  resolveDictionary,
  resolveProject,
} from "./workspace-resolvers";
import { localeField, projectField } from "./workspace-tool-fields";
import {
  CHANGE_TOOL,
  CREATE_TOOL,
  nothingToChange,
  READ_TOOL,
  registerWorkspaceTool,
  type WorkspaceToolRegistry,
} from "./workspace-tool";

const dictionaryField = z
  .string()
  .trim()
  .min(1)
  .max(256)
  .describe("The dictionary: its ID or exact name (case-insensitive).");

function dictionaryOf(dictionary: DictionaryRecord) {
  return {
    id: dictionary.id,
    name: dictionary.name,
    description: dictionary.description,
    status: dictionary.status,
    wordCount: dictionary.wordCount,
    updatedAt: dictionary.updatedAt,
  };
}

function projectOf({ projectId, projectName }: { projectId: string; projectName: string }) {
  return { projectId, projectName };
}

export function registerDictionaryMcpTools(registry: WorkspaceToolRegistry) {
  registerWorkspaceTool(
    registry,
    "dictionaries",
    {
      title: "List dictionaries",
      description:
        "List the workspace's spellcheck dictionaries with their status and word counts. These are spelling allow-lists; terminology lives in list_glossaries.",
      annotations: READ_TOOL,
      input: z.object({
        search: z
          .string()
          .trim()
          .min(1)
          .optional()
          .describe("Only dictionaries whose name or description contains this."),
        project: projectField.optional().describe("Only dictionaries this project uses."),
      }),
    },
    async ({ search, project }, context) => {
      const { client, org, signal } = context;
      const projectId = project ? (await resolveProject(context, project)).id : undefined;
      const dictionaries = await everyPage(async (page) => {
        const answer = await client.dictionary.list(org, { projectId, ...page }, { signal });
        return { rows: answer.dictionaries, total: answer.total };
      });
      const needle = search?.toLowerCase();
      const hidden = await context.hiddenFromAi.dictionaries();
      return {
        dictionaries: dictionaries
          .filter(({ id }) => !hidden.has(id))
          .filter(
            ({ name, description }) =>
              !needle ||
              name.toLowerCase().includes(needle) ||
              description.toLowerCase().includes(needle),
          )
          .map(dictionaryOf),
      };
    },
  );

  registerWorkspaceTool(
    registry,
    "dictionary",
    {
      title: "Dictionary detail",
      description:
        "Read one spellcheck dictionary: its settings, the projects that use it, and its words. Pass `locale` for one language's words.",
      annotations: READ_TOOL,
      input: z.object({
        id: dictionaryField,
        locale: localeField.optional().describe("Only words in this locale."),
        search: z.string().trim().min(1).optional().describe("Only words containing this."),
        limit: z.int().min(1).max(200).optional().describe("Words to list (default 100)."),
        offset: z.int().min(0).optional().describe("Words to skip."),
      }),
    },
    async ({ id, locale, search, limit, offset }, context) => {
      const { client, org, signal } = context;
      const dictionary = await resolveDictionary(context, id);
      const [{ projects }, { words, total }] = await Promise.all([
        client.dictionary.projects.list(org, dictionary.id, { signal }),
        client.dictionary.words.list(
          org,
          dictionary.id,
          { locale, q: search, limit: limit ?? 100, offset },
          { signal },
        ),
      ]);
      return {
        dictionary: dictionaryOf(dictionary),
        projects: projects.map(projectOf),
        words: words.map((word) => ({ id: word.id, locale: word.locale, word: word.word })),
        totalWords: total,
      };
    },
  );

  registerWorkspaceTool(
    registry,
    "create_dictionary",
    {
      title: "Create dictionary",
      description:
        "Create a spellcheck dictionary. Confirm the name with the user first. Add words and projects afterwards with update_dictionary.",
      annotations: CREATE_TOOL,
      input: z.object({
        name: z.string().trim().min(1).max(200).describe("The dictionary's name."),
        description: z.string().max(10_000).optional().describe("What the dictionary is for."),
      }),
    },
    async (body, { client, org, signal }) => {
      const { dictionary } = await client.dictionary.create(org, body, { signal });
      return { dictionary: dictionaryOf(dictionary) };
    },
  );

  registerWorkspaceTool(
    registry,
    "update_dictionary",
    {
      title: "Update dictionary",
      description:
        "Rename a spellcheck dictionary, rewrite its description, add or remove words, or attach and detach projects. Adding a word stops spelling warnings for it. For terminology use create_glossary_concept.",
      annotations: CHANGE_TOOL,
      input: z.object({
        id: dictionaryField,
        name: z.string().trim().min(1).max(200).optional(),
        description: z.string().max(10_000).optional(),
        addWords: z
          .array(z.object({ locale: localeField, word: z.string().trim().min(1).max(64) }))
          .min(1)
          .max(50)
          .optional()
          .describe("Words to allow in spellcheck."),
        removeWords: z
          .array(z.string().trim().min(1).max(256))
          .min(1)
          .max(50)
          .optional()
          .describe("Word IDs to remove, from dictionary."),
        addProjects: z.array(projectField).min(1).max(50).optional(),
        removeProjects: z.array(projectField).min(1).max(50).optional(),
      }),
    },
    async (
      { id: ref, name, description, addWords, removeWords, addProjects, removeProjects },
      context,
    ) => {
      if (
        name === undefined &&
        description === undefined &&
        !addWords &&
        !removeWords &&
        !addProjects &&
        !removeProjects
      ) {
        throw nothingToChange();
      }
      const { client, org, signal } = context;
      const current = await resolveDictionary(context, ref);
      const { projects: attached } = await client.dictionary.projects.list(org, current.id, {
        signal,
      });
      const projects = await changeProjects(context, {
        current: attached,
        add: addProjects,
        remove: removeProjects,
        attach: (projectId) =>
          client.dictionary.projects.attach(org, current.id, { projectId }, { signal }),
        detach: (projectId) =>
          client.dictionary.projects.detach(org, current.id, projectId, { signal }),
      });
      const body = {
        ...(name !== undefined && name !== current.name ? { name } : {}),
        ...(description !== undefined && description !== current.description
          ? { description }
          : {}),
      };
      if (Object.keys(body).length > 0) {
        await client.dictionary.update(org, current.id, body, { signal });
      }
      for (const word of addWords ?? []) {
        await client.dictionary.words.add(org, current.id, word, { signal });
      }
      for (const wordId of removeWords ?? []) {
        await client.dictionary.words.delete(org, current.id, wordId, { signal });
      }
      const { dictionary } = await client.dictionary.get(org, current.id, { signal });
      return {
        dictionary: dictionaryOf(dictionary),
        projects: projects.projects.map(projectOf),
        added: addWords?.length ?? 0,
        removed: removeWords?.length ?? 0,
        changed: [
          ...Object.keys(body),
          ...(addWords || removeWords ? ["words"] : []),
          ...(projects.changed ? ["projects"] : []),
        ],
      };
    },
  );
}
