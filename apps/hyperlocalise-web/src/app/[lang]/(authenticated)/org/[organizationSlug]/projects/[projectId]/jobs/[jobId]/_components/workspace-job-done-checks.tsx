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
import { buildProjectPath } from "@/components/app-shell/navigation-config";
import {
  JobDoneChecksGroup,
  type PanelLinkRenderer,
} from "@/packages/jobs/completing-jobs/job-done-checks-group";
import type { JobDoneChecks } from "@/packages/jobs/completing-jobs/job-turn";

import { useJobOpenQueries } from "./workspace-job-open-queries-notice";

function linkTo(href: string): PanelLinkRenderer {
  return function renderPanelLink(props) {
    return <OrgNavLink href={href} {...props} />;
  };
}

/** The job's editor on one of its quick filters. */
export function editorWithFilter(contentEditorHref: string, filter: "untranslated" | "qa_issues") {
  const [path, query = ""] = contentEditorHref.split("?");
  const params = new URLSearchParams(query);
  params.set("queueFilter", filter);
  return `${path}?${params.toString()}`;
}

/** `JobDoneChecksGroup` with the open queries by name, and links to what is left. */
export function WorkspaceJobDoneChecks({
  organizationSlug,
  projectId,
  checks,
  targetLocales,
  contentEditorHref,
}: {
  organizationSlug: string;
  projectId: string;
  checks: JobDoneChecks;
  targetLocales: readonly string[];
  /** Null for someone who may not open the job's editor. */
  contentEditorHref: string | null;
}) {
  const { queries } = useJobOpenQueries({
    organizationSlug,
    projectId,
    targetLocales: checks.openQueries > 0 ? targetLocales : [],
  });
  const queriesHref = buildProjectPath(organizationSlug, projectId, "issue-sheet");
  const editorLink = (filter: Parameters<typeof editorWithFilter>[1]) =>
    contentEditorHref ? linkTo(editorWithFilter(contentEditorHref, filter)) : null;
  return (
    <JobDoneChecksGroup
      checks={checks}
      queries={queries}
      renderUntranslatedLink={editorLink("untranslated")}
      renderMustFixLink={editorLink("qa_issues")}
      renderQueriesLink={linkTo(queriesHref)}
      renderQueryLink={(queryId) => linkTo(`${queriesHref}/${encodeURIComponent(queryId)}`)}
    />
  );
}
