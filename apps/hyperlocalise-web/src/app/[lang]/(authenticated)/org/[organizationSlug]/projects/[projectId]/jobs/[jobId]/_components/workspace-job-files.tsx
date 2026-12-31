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

import { DEFAULT_PROJECT_BRANCH_NAME } from "@/lib/projects/branches/project-branch-name";
import { JobFiles } from "@/packages/jobs/viewing-jobs/job-files";

import type { JobFile } from "./job-detail-types";
import { WorkspaceJobUrgentField } from "./workspace-job-urgent-field";

/** The editor on one file of the job, with only the job's strings. */
function fileHref(contentEditorHref: string, sourcePath: string) {
  const [path, query = ""] = contentEditorHref.split("?");
  const params = new URLSearchParams(query);
  params.set("sourcePath", sourcePath);
  return `${path}?${params.toString()}`;
}

/** `JobFiles` with links to the editor. A manager marks each file as urgent. */
export function WorkspaceJobFiles({
  organizationSlug,
  jobId,
  files,
  contentEditorHref,
  canMarkUrgent,
  showUrgent,
  queryKey,
  disabled,
}: {
  organizationSlug: string;
  jobId: string;
  files: readonly JobFile[];
  /** Null while the reader cannot open the job's strings. */
  contentEditorHref: string | null;
  canMarkUrgent: boolean;
  /** False once the job is finished, when nothing in it is urgent any more. */
  showUrgent: boolean;
  queryKey: readonly unknown[];
  disabled?: boolean;
}) {
  return (
    <JobFiles
      files={files.map((file) => ({
        ...file,
        branch: file.branch === DEFAULT_PROJECT_BRANCH_NAME ? null : file.branch,
      }))}
      showUrgent={showUrgent}
      renderLink={
        contentEditorHref
          ? (file) => <OrgNavLink href={fileHref(contentEditorHref, file.path)} />
          : undefined
      }
      renderUrgentField={
        canMarkUrgent
          ? (file) => (
              <WorkspaceJobUrgentField
                organizationSlug={organizationSlug}
                jobId={jobId}
                urgent={file.urgent}
                file={file}
                queryKey={queryKey}
                disabled={disabled}
              />
            )
          : undefined
      }
    />
  );
}
