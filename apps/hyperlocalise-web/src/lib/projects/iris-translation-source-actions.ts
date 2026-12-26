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
import { and, desc, eq, inArray, isNull, or } from "drizzle-orm";

import { db, schema } from "@/lib/database/client";
import {
  translationSourceDestinationFile,
  translationSourceDestinations,
  translationSourceReceipts,
  translationSourceSends,
} from "@/lib/projects/files/translation-as-source-views";
import { asString, fail, ok, type ActionResult } from "@/lib/projects/iris-action-result";

const TRANSLATION_SOURCE_ACTIONS = [
  "translation_source_destinations",
  "translation_source_destination_file",
  "translation_source_sent",
  "translation_source_received",
] as const;

type TranslationSourceAction = (typeof TRANSLATION_SOURCE_ACTIONS)[number];

export function isTranslationSourceAction(action: string): action is TranslationSourceAction {
  return (TRANSLATION_SOURCE_ACTIONS as readonly string[]).includes(action);
}

/**
 * What Iris shows of the files this project sends to other projects and gets from them. go-svc
 * says which projects the person can open (`apps/go-svc/project-translation-as-source.go`), and
 * no other project is named here.
 */
export async function readTranslationSource(
  action: TranslationSourceAction,
  project: typeof schema.projects.$inferSelect,
  payload: Record<string, unknown>,
): Promise<ActionResult> {
  const visibleProjects = await loadVisibleProjects(
    project.organizationId,
    payload.visibleProjectIds,
  );
  switch (action) {
    case "translation_source_destinations":
      return ok({ destinations: translationSourceDestinations({ project, visibleProjects }) });
    case "translation_source_sent":
      return ok({ sends: await translationSourceSends({ project, visibleProjects }) });
    case "translation_source_received":
      return ok({ received: await translationSourceReceipts({ project, visibleProjects }) });
    case "translation_source_destination_file": {
      const nameOf = new Map(visibleProjects.map(({ id, name }) => [id, name]));
      const destinationId = asString(payload.destinationProjectId);
      const destinationProject = visibleProjects.find(({ id }) => id === destinationId);
      if (!destinationProject) {
        return fail(404, "destination_project_not_found", "Project not found");
      }
      const destinationFile = await translationSourceDestinationFile({
        sourceProject: project,
        destinationProject,
        sourcePath: asString(payload.sourcePath),
        visibleProjectName: async (projectId) => nameOf.get(projectId) ?? null,
      });
      return destinationFile
        ? ok({ destinationFile })
        : fail(404, "source_file_not_found", "Source file not found");
    }
  }
}

async function loadVisibleProjects(organizationId: string, projectIds: unknown) {
  const ids = Array.isArray(projectIds)
    ? projectIds.filter((id): id is string => typeof id === "string")
    : [];
  if (ids.length === 0) return [];
  return db
    .select()
    .from(schema.projects)
    .where(
      and(
        eq(schema.projects.organizationId, organizationId),
        eq(schema.projects.source, "native"),
        inArray(schema.projects.id, ids),
        or(isNull(schema.projects.isActive), eq(schema.projects.isActive, true)),
      ),
    )
    .orderBy(desc(schema.projects.updatedAt));
}
