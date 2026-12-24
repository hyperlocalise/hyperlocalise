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
import { and, eq } from "drizzle-orm";

import type { ApiAuthContext } from "@/api/auth/workos";
import { db, schema } from "@/lib/database/client";
import {
  resolveTaskRouteProjectAccess,
  taskRouteAccessCovers,
  taskRouteAccessIsTaskScoped,
  type TaskRouteProjectAccess,
} from "@/lib/projects/jobs/task-access";

type ProjectRow = typeof schema.projects.$inferSelect;

/**
 * Who may use a project's translation builds, the same people as the single-file download: the
 * project's team, people with a project grant (held to its languages) and owners of open tasks
 * (held to their tasks' files and languages). `scoped` is set for the last two, who see only the
 * builds they started.
 */
export type TranslationBuildAccess = {
  project: ProjectRow;
  scoped: TaskRouteProjectAccess | null;
};

export async function resolveTranslationBuildAccess(
  auth: ApiAuthContext,
  projectId: string,
): Promise<TranslationBuildAccess | null> {
  const access = await resolveTaskRouteProjectAccess(auth, projectId);
  if (!access) {
    return null;
  }
  const [project] = await db
    .select()
    .from(schema.projects)
    .where(
      and(
        eq(schema.projects.organizationId, auth.organization.localOrganizationId),
        eq(schema.projects.id, projectId),
      ),
    )
    .limit(1);
  if (!project) {
    return null;
  }
  const scoped = access.kind === "team" && !access.grantScope ? null : access;
  return { project, scoped };
}

/**
 * Whether the person may read these files' source text, which is all a pseudo-translation has:
 * people held to some languages need one of the project's in which every file is theirs.
 */
export function translationBuildAccessCoversSource(
  access: TranslationBuildAccess,
  sourcePaths: readonly string[] | undefined,
): boolean {
  return (
    !access.scoped ||
    scopedTranslationBuildLocales(access.scoped, {
      projectTargetLocales: access.project.targetLocales,
      locales: undefined,
      sourcePaths,
    }) !== null
  );
}

/**
 * The locales a scoped person may build for the files they asked for: every pair of file and
 * locale must be theirs. Without files named, only locales their grants reach in full count,
 * since a task covers its own file alone. Null when they asked for a locale they cannot build.
 */
export function scopedTranslationBuildLocales(
  access: TaskRouteProjectAccess,
  input: {
    projectTargetLocales: readonly string[];
    locales: readonly string[] | undefined;
    sourcePaths: readonly string[] | undefined;
  },
): string[] | null {
  const sourcePaths = input.sourcePaths?.length ? input.sourcePaths : null;
  const covers = (locale: string) =>
    sourcePaths
      ? sourcePaths.every((sourcePath) => taskRouteAccessCovers(access, { sourcePath, locale }))
      : !taskRouteAccessIsTaskScoped(access, locale);

  if (input.locales?.length) {
    return input.locales.every(covers) ? [...input.locales] : null;
  }
  const locales = input.projectTargetLocales.filter(covers);
  return locales.length > 0 ? locales : null;
}
