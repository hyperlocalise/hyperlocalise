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
import type { GuidelineDocument } from "@/lib/go-svc/go-svc-guidelines-api";

/** Org-wide guidelines that can be attached to a project (not global, not already assigned). */
export function assignableGuidelinesForProject(
  documents: GuidelineDocument[],
  assignments: Map<string, string[]>,
  projectId: string,
): GuidelineDocument[] {
  return documents.filter((document) => {
    if (document.isGlobal) {
      return false;
    }
    if (document.projectId != null) {
      return false;
    }
    const projectIds = assignments.get(document.id) ?? [];
    return !projectIds.includes(projectId);
  });
}
