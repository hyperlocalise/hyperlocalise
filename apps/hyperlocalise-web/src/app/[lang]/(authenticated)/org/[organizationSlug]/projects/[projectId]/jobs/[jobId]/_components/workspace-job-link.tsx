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

import type { JobLinkRenderer } from "@/packages/jobs/following-jobs/job-activity-view";

import { buildJobDetailHref } from "../../../../../jobs/_components/jobs-view-helpers";

/** Links to the page of another job in the same project. */
export const workspaceJobLink = jobLinkIn("underline underline-offset-4");

/** The same for a row of the side panel, where the link reads as the row's own text. */
export const nextJobLink = jobLinkIn("hover:underline");

function jobLinkIn(className: string) {
  return (organizationSlug: string, projectId: string): JobLinkRenderer =>
    function renderJobLink({ jobId, children }) {
      const href = buildJobDetailHref(organizationSlug, projectId, jobId);
      return href ? (
        <OrgNavLink href={href} className={className}>
          {children}
        </OrgNavLink>
      ) : null;
    };
}
