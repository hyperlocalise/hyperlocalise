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
import { normalizeProjectId } from "@/lib/projects/identity/project-id";

/**
 * Where the browser stages one project file before an upload or import route reads it.
 *
 * The browser may hold a percent-encoded project id from the page URL while the API
 * sees the decoded one, and provider ids contain characters such as `:` or `/`. Both
 * sides normalize the id and keep it to path-safe characters so they agree on the prefix.
 * Staged pathnames also carry a random UUID, which is what keeps one upload private to
 * the person who made it.
 */
export function stagedProjectUploadPrefix(projectId: string) {
  const safeProjectId = normalizeProjectId(projectId).replace(/[^A-Za-z0-9_-]/g, "_");
  return `staged-uploads/projects/${safeProjectId}/`;
}
