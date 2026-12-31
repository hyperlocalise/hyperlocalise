"use client";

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
import { OrgNavLink } from "@/components/app-shell/org-nav-link";

import type { ActivityLogLinks } from "@/packages/workspace/following-activity/activity-log-list";

/** Where the entries of the activity log link to. Without a workspace, only to what changed. */
export function workspaceActivityLogLinks(organizationSlug?: string): ActivityLogLinks {
  return {
    renderTarget: (href, link) => <OrgNavLink {...link} ref={undefined} href={href} />,
    renderJob: organizationSlug
      ? ({ projectId, jobId }, link) => (
          <OrgNavLink
            {...link}
            ref={undefined}
            href={`/org/${organizationSlug}/projects/${encodeURIComponent(projectId)}/jobs/${encodeURIComponent(jobId)}`}
          />
        )
      : undefined,
    renderApiKeys: organizationSlug
      ? (link) => (
          <OrgNavLink
            {...link}
            ref={undefined}
            href={`/org/${organizationSlug}/settings/api-keys`}
          />
        )
      : undefined,
  };
}
