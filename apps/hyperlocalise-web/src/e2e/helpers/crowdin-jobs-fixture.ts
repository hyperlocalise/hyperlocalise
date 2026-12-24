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
/**
 * A workspace connected to its own Crowdin project in docker/crowdin-mock-e2e: one file with two
 * untranslated strings, two members and three tasks, next to a native project with one job.
 */
import { randomInt, randomUUID } from "node:crypto";

import { db } from "@/lib/database/client";
import { insertJobs } from "@/lib/job-change-events/job-writes";
import {
  encodeProviderJobId,
  encodeProviderProjectId,
} from "@/lib/providers/jobs/tms-provider-resource-id";

import { organizationPath } from "../constants";
import {
  readCrowdinRequests,
  seedCrowdinConnection,
  type CrowdinMockProject,
  type CrowdinMockTask,
} from "./crowdin-glossary-fixture";
import type { EmulatorIdentity } from "./emulator-identity";
import { provisionNativeProjectFixture } from "./issue-sheet-fixture";
import { seedMyJobs } from "./my-jobs-fixture";

const DAY_MS = 86_400_000;
export const CROWDIN_TARGET_LANGUAGE = "fr";

/** One Crowdin project. Its names and numeric ids are its own, so no other test's can match. */
export function buildCrowdinJobsAccount() {
  const suffix = randomUUID().slice(0, 8);
  const base = randomInt(100_000, 900_000) * 100;
  const file = { id: base + 1, name: `checkout-${suffix}.json` };
  const strings = {
    pay: { id: base + 11, fileId: file.id, identifier: "cart.pay", text: `Pay now ${suffix}` },
    cancel: { id: base + 12, fileId: file.id, identifier: "cart.cancel", text: `Cancel ${suffix}` },
  };
  const members = {
    ana: { id: base + 21, username: `ana_${suffix}`, fullName: `Ana Moreau ${suffix}` },
    ben: { id: base + 22, username: `ben_${suffix}`, fullName: `Ben Okafor ${suffix}` },
  };
  /** Still on a task, but no longer a member of the project. */
  const leaver = { id: base + 23, username: `leaver_${suffix}` };

  const assigned = ({ id, username }: { id: number; username: string }) => ({ id, username });
  const task = (
    offset: number,
    input: Pick<CrowdinMockTask, "title" | "status"> & Partial<CrowdinMockTask>,
  ) => ({
    id: base + offset,
    targetLanguageId: CROWDIN_TARGET_LANGUAGE,
    fileIds: [file.id],
    ...input,
  });
  const tasks = {
    translate: task(31, {
      title: `Translate checkout ${suffix}`,
      status: "in_progress",
      description: `Keep the tone friendly ${suffix}`,
      assignees: [assigned(members.ana)],
      deadline: new Date(Date.now() + 5 * DAY_MS).toISOString(),
    }),
    inReview: task(32, {
      title: `Review checkout ${suffix}`,
      status: "review",
      assignees: [assigned(members.ben)],
    }),
    withLeaver: task(33, {
      title: `Finish checkout ${suffix}`,
      status: "in_progress",
      assignees: [assigned(members.ana), leaver],
    }),
  } satisfies Record<string, CrowdinMockTask>;

  const project: CrowdinMockProject = {
    id: base,
    name: `Storefront ${suffix}`,
    targetLanguageIds: [CROWDIN_TARGET_LANGUAGE],
    members: Object.values(members),
    files: [file],
    strings: Object.values(strings),
    tasks: Object.values(tasks),
  };
  return { suffix, project, file, strings, members, leaver, tasks };
}

/** Sign this person in once before, so their user row exists. */
export async function provisionCrowdinJobsWorkspace(admin: EmulatorIdentity) {
  const native = await provisionNativeProjectFixture(admin, "Native jobs");
  const account = buildCrowdinJobsAccount();
  const nativeJobTitle = `Native job ${account.suffix}`;
  await insertJobs(db, {
    values: {
      id: `job_${randomUUID()}`,
      organizationId: native.organizationId,
      projectId: native.projectId,
      createdByUserId: native.userId,
      ownerUserId: native.userId,
      assigneeType: "user",
      kind: "translation",
      status: "queued",
      inputPayload: {
        sourceLocale: "en-US",
        targetLocales: ["fr-FR"],
        metadata: { title: nativeJobTitle },
      },
    },
  });
  const { token } = await seedCrowdinConnection({
    organizationId: native.organizationId,
    userIds: [native.userId],
    data: { projects: [account.project], glossaries: [] },
  });
  return { ...account, organizationSlug: native.organizationSlug, nativeJobTitle, token };
}

export type CrowdinJobsWorkspace = Awaited<ReturnType<typeof provisionCrowdinJobsWorkspace>>;

/**
 * A workspace whose admin is Ana in Crowdin. Of the three tasks, the running one and the one in
 * review are Ana's, and the third is Ben's. Two post-edits of our own are due before and after the
 * review. Sign this person in once before, so their user row exists.
 */
export async function provisionCrowdinMyJobs(admin: EmulatorIdentity) {
  const native = await provisionNativeProjectFixture(admin, "Native jobs");
  const { suffix, project, members, leaver, tasks } = buildCrowdinJobsAccount();
  const own: Record<keyof typeof tasks, CrowdinMockTask> = {
    translate: tasks.translate,
    inReview: {
      ...tasks.inReview,
      assignees: [members.ana],
      deadline: new Date(Date.now() + 2 * DAY_MS).toISOString(),
    },
    withLeaver: { ...tasks.withLeaver, assignees: [members.ben, leaver] },
  };
  const nativeJob = (title: string, dueInDays: number) => ({
    title: `${title} ${suffix}`,
    status: "waiting_for_review" as const,
    step: "edit" as const,
    makerUserId: native.userId,
    ownerUserId: native.userId,
    dueInDays,
  });
  const [dueInThreeDays, dueTomorrow] = await seedMyJobs(native, [
    nativeJob("Due in three days", 3),
    nativeJob("Due tomorrow", 1),
  ]);
  await seedCrowdinConnection({
    organizationId: native.organizationId,
    userIds: [native.userId],
    data: {
      projects: [{ ...project, tasks: Object.values(own) }],
      glossaries: [],
      userId: members.ana.id,
    },
  });
  return {
    organizationSlug: native.organizationSlug,
    project,
    tasks: own,
    nativeJobIds: { dueInThreeDays: dueInThreeDays!, dueTomorrow: dueTomorrow! },
  };
}

/** The app's page of a Crowdin task. */
export function crowdinJobPath(workspace: CrowdinJobsWorkspace, task: { id: number }) {
  const externalProjectId = String(workspace.project.id);
  const projectId = encodeProviderProjectId({ providerKind: "crowdin", externalProjectId });
  const jobId = encodeProviderJobId({
    providerKind: "crowdin",
    externalProjectId,
    externalJobId: String(task.id),
  });
  return organizationPath(
    workspace.organizationSlug,
    `/projects/${encodeURIComponent(projectId)}/jobs/${encodeURIComponent(jobId)}`,
  );
}

/** What Crowdin was sent to one path under the project, such as `/tasks/12`, oldest first. */
export async function crowdinWrites(
  workspace: CrowdinJobsWorkspace,
  method: "POST" | "PATCH",
  path: string,
) {
  const requests = await readCrowdinRequests(workspace.token);
  return requests
    .filter(
      (request) =>
        request.method === method && request.path === `/projects/${workspace.project.id}${path}`,
    )
    .map((request) => request.body);
}
