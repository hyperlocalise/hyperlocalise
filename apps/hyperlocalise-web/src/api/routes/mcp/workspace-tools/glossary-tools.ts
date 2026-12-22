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

import type { GlossaryRecord } from "@/lib/go-svc/go-svc-client.types";

import { changeProjects, resolveGlossary, resolveProject } from "./workspace-resolvers";
import { localeField, projectField } from "./workspace-tool-fields";
import {
  CHANGE_TOOL,
  CREATE_TOOL,
  nothingToChange,
  registerWorkspaceTool,
  type WorkspaceToolRegistry,
} from "./workspace-tool";

function glossaryOf(glossary: GlossaryRecord) {
  return {
    id: glossary.id,
    name: glossary.name,
    description: glossary.description,
    sourceLocale: glossary.sourceLocale,
    locales: glossary.localeCoverage,
    termCount: glossary.termCount,
    projectCount: glossary.projectCount,
    updatedAt: glossary.updatedAt,
  };
}

export function registerGlossaryMcpTools(registry: WorkspaceToolRegistry) {
  registerWorkspaceTool(
    registry,
    "create_glossary",
    {
      title: "Create glossary",
      description:
        "Create a native glossary with its source locale and optional projects. Confirm the name and source locale with the user first. Add terms afterwards with create_glossary_concept.",
      annotations: CREATE_TOOL,
      input: z.object({
        name: z.string().trim().min(1).max(200).describe("The glossary's name."),
        sourceLocale: localeField.describe("The locale source terms are written in."),
        description: z.string().max(10_000).optional().describe("What the glossary is for."),
        projects: z.array(projectField).max(50).optional().describe("Projects that should use it."),
      }),
    },
    async ({ name, sourceLocale, description, projects }, context) => {
      const { client, org, signal } = context;
      const records = await Promise.all(
        (projects ?? []).map((ref) => resolveProject(context, ref)),
      );
      const { glossary } = await client.glossary.create(
        org,
        {
          name,
          sourceLocale,
          description,
          ...(records.length > 0 ? { projectIds: records.map(({ id }) => id) } : {}),
        },
        { signal },
      );
      return { glossary: glossaryOf(glossary) };
    },
  );

  registerWorkspaceTool(
    registry,
    "update_glossary",
    {
      title: "Update glossary",
      description:
        "Rename a native glossary, rewrite its description, or attach and detach projects. Returns the glossary as it now is and which fields changed.",
      annotations: CHANGE_TOOL,
      input: z.object({
        id: z.string().trim().min(1).max(256).describe("The glossary: its ID or exact name."),
        name: z.string().trim().min(1).max(200).optional(),
        description: z.string().max(10_000).optional(),
        addProjects: z
          .array(projectField)
          .min(1)
          .max(50)
          .optional()
          .describe("Projects that should start using this glossary."),
        removeProjects: z
          .array(projectField)
          .min(1)
          .max(50)
          .optional()
          .describe("Projects that should stop using this glossary."),
      }),
    },
    async ({ id: ref, name, description, addProjects, removeProjects }, context) => {
      if (name === undefined && description === undefined && !addProjects && !removeProjects) {
        throw nothingToChange();
      }
      const { client, org, signal } = context;
      const current = await resolveGlossary(context, ref);
      const { projects: attached } = await client.glossary.projects.list(org, current.id, {
        signal,
      });
      const projects = await changeProjects(context, {
        current: attached,
        add: addProjects,
        remove: removeProjects,
        attach: (projectId) =>
          client.glossary.projects.attach(org, current.id, { projectId }, { signal }),
        detach: (projectId) =>
          client.glossary.projects.detach(org, current.id, projectId, { signal }),
      });
      const body = {
        ...(name !== undefined && name !== current.name ? { name } : {}),
        ...(description !== undefined && description !== current.description
          ? { description }
          : {}),
      };
      const changed = [...Object.keys(body), ...(projects.changed ? ["projects"] : [])];
      if (Object.keys(body).length > 0) {
        await client.glossary.update(org, current.id, body, { signal });
      }
      const glossary =
        changed.length > 0
          ? (await client.glossary.get(org, current.id, { signal })).glossary
          : current;
      return {
        glossary: glossaryOf(glossary),
        projects: projects.projects.map(({ projectId, projectName }) => ({
          projectId,
          projectName,
        })),
        changed,
      };
    },
  );
}
