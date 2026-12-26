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
import { isInVendorTeam, vendorHomePath } from "@/api/auth/vendor-access";
import { parseProviderProjectId } from "@/lib/providers/jobs/tms-provider-resource-id";
import { findOwnedFileTask } from "@/lib/projects/jobs/task-access";
import { findAvailableTask } from "@/lib/projects/jobs/task-audience";
import { findManagedTeamTask } from "@/lib/projects/jobs/team-task";
import { normalizeProjectId } from "@/lib/projects/identity/project-id";
import { canManageAnyJob } from "@/lib/projects/jobs/job-management-access";
import { requireAppAuthContext } from "@/lib/workos/app-auth";
import { generateAuthenticatedPageMetadata } from "@/lib/seo/authenticated-page-metadata";

import { JobDetailPageContent } from "./_components/job-detail-page-content";

export async function generateMetadata({ params }: { params: Promise<{ lang: string }> }) {
  return generateAuthenticatedPageMetadata(params, "projectJobDetail");
}

export default function ProjectJobDetailPage({
  params,
}: {
  params: Promise<{ organizationSlug: string; projectId: string; jobId: string }>;
}) {
  return <ProjectJobDetailPageLoader params={params} />;
}

async function ProjectJobDetailPageLoader({
  params,
}: {
  params: Promise<{ organizationSlug: string; projectId: string; jobId: string }>;
}) {
  const { organizationSlug, projectId: rawProjectId, jobId: rawJobId } = await params;
  const projectId = normalizeProjectId(rawProjectId);
  // A provider job's ID has colons, which the address holds encoded (`ext%3Acrowdin%3A1%3A9`).
  const jobId = normalizeProjectId(rawJobId);
  // Open to vendors (`vendor-access.ts`), for an open or waiting task they own, one given to a
  // vendor team they manage, or one they may claim.
  const auth = await requireAppAuthContext({ organizationSlug, allowVendor: true });
  const isVendor = isInVendorTeam(auth);
  // A person is here through the project's team, as before, or only through a task they own:
  // a vendor always, anyone else when the project is outside their teams. A task owner gets
  // the task's details, Open Editor and Mark done, and none of the page's other controls,
  // which all go through the team. (A provider project is not asked about: only native
  // projects have such tasks, and asking would call the provider on every page load.)
  let taskOwnerOnly = false;
  // A vendor team's manager hands the team's tasks out from here (`team-task.ts`).
  let canHandOutTask = false;
  const isNativeProject = !parseProviderProjectId(projectId);
  const hasTeamAccess = !isNativeProject || (await canAccessProject(auth, projectId));
  // Through project access grants only: they see the job, and change it from the editor, where
  // their grants' languages hold (`lib/projects/access/project-grant-scope.ts`).
  const grantOnly =
    !isVendor &&
    !hasTeamAccess &&
    Boolean(await canAccessProject(auth, projectId, { includeGrants: true }));
  if (isVendor || (!hasTeamAccess && !grantOnly)) {
    const task = await findOwnedFileTask({
      organizationId: auth.organization.localOrganizationId,
      userId: auth.user.localUserId,
      jobId,
      includeWaiting: true,
    });
    const teamTask = isVendor
      ? await findManagedTeamTask({
          organizationId: auth.organization.localOrganizationId,
          userId: auth.user.localUserId,
          jobId,
        })
      : null;
    // An unclaimed task they may claim (`task-audience.ts`): its page, to claim it.
    const availableTask = task
      ? null
      : await findAvailableTask({
          organizationId: auth.organization.localOrganizationId,
          userId: auth.user.localUserId,
          jobId,
        });
    canHandOutTask = Boolean(teamTask && teamTask.projectId === projectId);
    taskOwnerOnly =
      Boolean(task && task.projectId === projectId) ||
      Boolean(availableTask && availableTask.projectId === projectId) ||
      canHandOutTask;
    if (isVendor && !taskOwnerOnly) {
      redirect(vendorHomePath(organizationSlug));
    }
  }
  const mayWorkOnJobs = hasCapability(auth.membership.role, "jobs:write");
  const canEditJobFields = mayWorkOnJobs && !taskOwnerOnly && !grantOnly;
  // A vendor finishes only their own tasks, whatever their role. So does someone reaching the
  // project through grants only: the job routes are the owning team's.
  const canMarkAnyTaskDone =
    !isVendor && !grantOnly && hasCapability(auth.membership.role, "reviews:approve");
  // Managers reopen any done task; the job's creator theirs (`mayManageJob` in go-svc).
  const canManageAnyJobs = canEditJobFields && !isVendor && canManageAnyJob(auth.membership.role);
  const canEditSharedCredentialProviderJobFields = isWorkspaceOperatorRole(auth.membership.role);

  return (
    <JobDetailPageContent
      jobId={jobId}
      organizationSlug={organizationSlug}
      projectId={projectId}
      canEditJobFields={canEditJobFields}
      canMarkAnyTaskDone={canMarkAnyTaskDone}
      canManageAnyJobs={canManageAnyJobs}
      taskOwnerOnly={taskOwnerOnly}
      canHandOutTask={canHandOutTask && mayWorkOnJobs}
      canMarkOwnTaskDone={mayWorkOnJobs}
      currentUserId={auth.user.localUserId}
      canEditSharedCredentialProviderJobFields={canEditSharedCredentialProviderJobFields}
    />
  );
}
