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
import { redirect } from "next/navigation";

import { hasCapability, isWorkspaceOperatorRole } from "@/api/auth/policy";
import { canAccessProject } from "@/api/auth/team-access";
import { isAiActionAllowed, isTranslationImportAllowed } from "@/api/auth/capability-guards";
import { isInVendorTeam, vendorHomePath } from "@/api/auth/vendor-access";
import { normalizeProjectId } from "@/lib/projects/identity/project-id";
import { findOwnedFileTask } from "@/lib/projects/jobs/task-access";
import { requireAppAuthContext } from "@/lib/workos/app-auth";
import { isReleaseContentEditorAllFilesEnabled } from "@/lib/flags/release-flags";
import {
  parseCatWorkspaceQueueAdvancedParam,
  parseCatWorkspaceQueueFilterQualifierParam,
  parseCatWorkspaceQueueSortParam,
  parseCatWorkspaceSearchParam,
} from "@/lib/projects/content-editor/content-editor-workspace-query-params";
import {
  parseJobContentEditorQueueFilterParam,
  resolveDefaultJobContentEditorQueueFilter,
} from "@/lib/projects/job-content-editor-routing";
import { parseProviderProjectId } from "@/lib/providers/jobs/tms-provider-resource-id";
import { resolveJobContentEditorInitialQueueFilter } from "@/lib/projects/resolve-job-content-editor-initial-queue-filter";
import {
  contentEditorAllFilesProviderKindFromTarget,
  resolveProjectResourceTarget,
} from "@/api/routes/project/project.shared";
import { generateAuthenticatedPageMetadata } from "@/lib/seo/authenticated-page-metadata";

import { JobContentEditorPageContent } from "./_components/job-content-editor-page-content";
import { TaskJobContentEditor } from "./_components/task-job-content-editor";

// The task and its strings to show first are read here, so the browser must not show an earlier copy.
export const unstable_dynamicStaleTime = 0;

export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }) {
  return generateAuthenticatedPageMetadata(params, "projectJobStrings");
}

export default function ProjectJobStringsPage({
  params,
  searchParams,
}: {
  params: Promise<{ organizationSlug: string; projectId: string; jobId: string }>;
  searchParams: Promise<{
    sourcePath?: string;
    storedFileId?: string;
    sourcePaths?: string;
    targetLocale?: string;
    segment?: string;
    queueFilter?: string;
    queueSort?: string;
    search?: string;
    queueFilterQualifier?: string;
    queueAdvanced?: string;
  }>;
}) {
  return <ProjectJobStringsPageLoader params={params} searchParams={searchParams} />;
}

async function ProjectJobStringsPageLoader({
  params,
  searchParams,
}: {
  params: Promise<{ organizationSlug: string; projectId: string; jobId: string }>;
  searchParams: Promise<{
    sourcePath?: string;
    storedFileId?: string;
    sourcePaths?: string;
    targetLocale?: string;
    segment?: string;
    queueFilter?: string;
    queueSort?: string;
    search?: string;
    queueFilterQualifier?: string;
    queueAdvanced?: string;
  }>;
}) {
  const { organizationSlug, projectId, jobId: rawJobId } = await params;
  // A provider job's ID has colons, which the address holds encoded (`ext%3Acrowdin%3A1%3A9`).
  const jobId = normalizeProjectId(rawJobId);
  const {
    sourcePath,
    storedFileId,
    sourcePaths,
    targetLocale,
    segment,
    queueFilter,
    queueSort,
    search,
    queueFilterQualifier,
    queueAdvanced,
  } = await searchParams;
  // Open to vendors (`vendor-access.ts`), who reach the editor only through an open task.
  const auth = await requireAppAuthContext({ organizationSlug, allowVendor: true });
  const isVendor = isInVendorTeam(auth);
  // Through the project's team, as before; otherwise through an open task the person owns,
  // which shows that task's file and languages and nothing else of the project.
  // A provider project is not asked about: only native projects have such tasks, and asking
  // would call the provider on every load.
  const throughTeam =
    !isVendor &&
    (Boolean(parseProviderProjectId(projectId)) ||
      Boolean(await canAccessProject(auth, projectId)));
  if (!throughTeam) {
    const task = await findOwnedFileTask({
      organizationId: auth.organization.localOrganizationId,
      userId: auth.user.localUserId,
      jobId,
    });
    if (task && task.projectId === normalizeProjectId(projectId)) {
      return (
        <TaskJobContentEditor
          aiSuggestionAllowed={isAiActionAllowed(auth.membership.role)}
          // Translators change strings one at a time; reviewers and managers keep find and replace.
          canFindReplace={auth.membership.role !== "translator"}
          organizationSlug={organizationSlug}
          projectId={task.projectId}
          jobId={jobId}
          targetLocale={targetLocale ?? null}
          initialSegmentKey={segment ?? null}
          initialQueueFilter={
            parseJobContentEditorQueueFilterParam(queueFilter) ??
            resolveDefaultJobContentEditorQueueFilter(
              task.step === "translate"
                ? {
                    kind: "translation",
                    status: "waiting_for_review",
                    inputPayload: { metadata: { workflowTaskStep: "translate" } },
                  }
                : { kind: "proofread", status: "waiting_for_review" },
            )
          }
          initialQueueSort={parseCatWorkspaceQueueSortParam(queueSort) ?? "file_order"}
          initialSearch={parseCatWorkspaceSearchParam(search)}
        />
      );
    }
    if (isVendor) {
      redirect(vendorHomePath(organizationSlug));
    }
  }
  const target = await resolveProjectResourceTarget(auth, projectId);
  const contentEditorAllFilesEnabled = await isReleaseContentEditorAllFilesEnabled(
    contentEditorAllFilesProviderKindFromTarget(target),
  );

  const initialQueueFilter = await resolveJobContentEditorInitialQueueFilter({
    auth,
    jobId,
    queueFilterParam: queueFilter,
  });

  return (
    <JobContentEditorPageContent
      organizationSlug={organizationSlug}
      projectId={projectId}
      jobId={jobId}
      sourcePath={sourcePath ?? null}
      storedFileId={storedFileId ?? null}
      sourcePaths={sourcePaths ?? null}
      targetLocale={targetLocale ?? null}
      initialSegmentKey={segment ?? null}
      initialQueueFilter={initialQueueFilter}
      initialQueueSort={parseCatWorkspaceQueueSortParam(queueSort) ?? "file_order"}
      initialSearch={parseCatWorkspaceSearchParam(search)}
      initialQueueFilterQualifier={parseCatWorkspaceQueueFilterQualifierParam(queueFilterQualifier)}
      initialQueueAdvanced={parseCatWorkspaceQueueAdvancedParam(queueAdvanced)}
      contentEditorAllFilesEnabled={contentEditorAllFilesEnabled}
      canWriteDictionaries={hasCapability(auth.membership.role, "dictionaries:write")}
      canImportTranslations={isTranslationImportAllowed(auth.membership.role)}
      canManageAutomations={isWorkspaceOperatorRole(auth.membership.role)}
    />
  );
}
