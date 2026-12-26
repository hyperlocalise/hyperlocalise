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
import { saveProjectRepositoriesBodySchema } from "@/api/routes/project/project-repositories.schema";
import { fail, ok, type ActionResult } from "@/lib/projects/iris-action-result";
import { projectRepositoryService } from "@/lib/projects/repositories/project-repository-service";

/**
 * The code repositories of a native project for Iris, through go-svc: what the web app's own
 * repositories route answers with.
 */
export async function readRepositories(project: {
  id: string;
  organizationId: string;
}): Promise<ActionResult> {
  const { source, repositories } = await projectRepositoryService.resolveScope({
    organizationId: project.organizationId,
    projectId: project.id,
  });
  return ok({ projectRepositories: { source, editable: true, repositories } });
}

/** Replaces the project's repositories, in the order they are searched. */
export async function saveRepositories(
  caller: { project: { id: string; organizationId: string }; userId: string },
  payload: Record<string, unknown>,
): Promise<ActionResult> {
  const body = saveProjectRepositoriesBodySchema.safeParse(payload);
  if (!body.success) {
    return fail(400, "invalid_project_repositories_payload", "Invalid repositories");
  }
  await projectRepositoryService.replace({
    organizationId: caller.project.organizationId,
    projectId: caller.project.id,
    repositories: body.data.repositories,
    userId: caller.userId,
  });
  return readRepositories(caller.project);
}
