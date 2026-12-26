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
import { canAccessProject, resolveCallerProjectAccessLevel } from "@/api/auth/team-access";
import { isInVendorTeam } from "@/api/auth/vendor-access";
import type { ApiAuthContext } from "@/api/auth/workos";
import { grantScopeAllowsLocale } from "@/lib/projects/access/project-grant-policy";
import { loadOwnedTaskFiles } from "@/lib/projects/jobs/task-access";

/** The file and language whose comments a picture was added to. */
export type CommentImagePlace = {
  projectId: string;
  sourcePath: string;
  targetLocale: string;
};

/** Reads where a stored file was added, or null when it is not a picture from a comment. */
export function readCommentImagePlace(file: {
  projectId: string | null;
  metadata: Record<string, unknown> | null;
}): CommentImagePlace | null {
  const { uploadSurface, sourcePath, targetLocale } = file.metadata ?? {};
  if (
    uploadSurface !== "string_comment" ||
    !file.projectId ||
    typeof sourcePath !== "string" ||
    typeof targetLocale !== "string"
  ) {
    return null;
  }
  return { projectId: file.projectId, sourcePath, targetLocale };
}

/**
 * Whether the person may open a picture from a comment: whoever may read the comments of its file
 * in its language, which are people in the project and the owner of an open task on the file, a
 * vendor included. go-svc stores the picture and keeps the same rule in `mayReadCommentImage`
 * (apps/go-svc/editor-cat-comment-images.go). Keep them in step.
 */
export async function canReadCommentImage(
  auth: ApiAuthContext,
  place: CommentImagePlace,
): Promise<boolean> {
  if (
    !isInVendorTeam(auth) &&
    (await canAccessProject(auth, place.projectId, { includeGrants: true }))
  ) {
    const level = await resolveCallerProjectAccessLevel(auth, place.projectId);
    if (level.kind === "full" || grantScopeAllowsLocale(level.scope, "read", place.targetLocale)) {
      return true;
    }
  }
  const taskFiles = await loadOwnedTaskFiles(auth, place.projectId);
  return taskFiles.some(
    (file) =>
      file.sourcePath === place.sourcePath && file.targetLocales.includes(place.targetLocale),
  );
}
