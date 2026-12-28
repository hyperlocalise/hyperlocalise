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
import { randomUUID } from "node:crypto";

import { db, schema } from "@/lib/database/client";
import type { JobProgress } from "@/packages/jobs/tracking-jobs/job-plan-filter";
import { insertJobs } from "@/lib/job-change-events/job-writes";
import {
  ensureDefaultWorkspaceTeam,
  ensureDefaultWorkspaceTeamMembership,
} from "@/lib/teams/default-workspace-team";

import { provisionWorkspaceMember } from "../fixtures/browser";
import { seedSourceFile, type SeededFile } from "./content-editor-fixture";
import type { EmulatorIdentity } from "./emulator-identity";
import { createTeam, localIds } from "./library-fixture";

const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;

/** Where a job's last update falls in the list's date groups. */
export type JobsListDateGroup = "today" | "yesterday" | "previousWeek" | "older";

export type JobsListStatus =
  | "queued"
  | "running"
  | "waiting_for_review"
  | "succeeded"
  | "failed"
  | "cancelled";

export type SeededListJob = {
  id: string;
  title: string;
  project: "a" | "b";
  status: JobsListStatus;
  group: JobsListDateGroup;
  updatedAt: Date;
  /** The language the job translates into. */
  language: string;
  /** False for a job nobody has. The admin has the others. */
  hasOwner: boolean;
  dueInDays?: number;
  /** How far the job's strings are. Left out for a job without strings. */
  progress?: JobProgress;
};

export type JobsListFixture = {
  projectA: { id: string; name: string };
  projectB: { id: string; name: string };
  /** Every seeded job, the open team task included, newest first. */
  jobs: SeededListJob[];
  /** A job with its own title on a file whose name is not in the title. */
  titledFileJob: SeededListJob;
  /** The file name of `titledFileJob`, as search finds it. */
  titledFileName: string;
  /** An open task nobody has yet that the admin may claim: their only Available job. */
  openTask: SeededListJob;
  /** Eight words in three strings, one of them translated, and one comment that is not resolved. */
  startedJob: SeededListJob;
  /** A translator in project A's team only, signed in never. */
  translator: EmulatorIdentity;
};

type JobSpec = {
  key: string;
  project: "a" | "b";
  status: JobsListStatus;
  /** How long before the seed the job was last updated. */
  ageMs: number;
  dueInDays?: number;
  /** French when left out. */
  language?: string;
  /** Set for a job nobody has. */
  unassigned?: boolean;
};

/**
 * Today's jobs are minutes old; a run in the first minutes after midnight would put them on the
 * day before. The others are whole days back, which every time zone puts on the day before,
 * three days before, and so on.
 */
const AGE = {
  today: (minutes: number) => minutes * MINUTE_MS,
  daysAgo: (days: number, minutes = 0) => days * DAY_MS + minutes * MINUTE_MS,
};

const JOB_SPECS: readonly JobSpec[] = [
  { key: "queued-a", project: "a", status: "queued", ageMs: AGE.today(1), dueInDays: 3 },
  { key: "running-a", project: "a", status: "running", ageMs: AGE.today(2), language: "de-DE" },
  { key: "failed-a", project: "a", status: "failed", ageMs: AGE.today(3) },
  {
    key: "review-a",
    project: "a",
    status: "waiting_for_review",
    ageMs: AGE.daysAgo(1),
    language: "de-DE",
    unassigned: true,
  },
  { key: "succeeded-a", project: "a", status: "succeeded", ageMs: AGE.daysAgo(3) },
  { key: "cancelled-a", project: "a", status: "cancelled", ageMs: AGE.daysAgo(20) },
  { key: "queued-b", project: "b", status: "queued", ageMs: AGE.today(4) },
  { key: "succeeded-b", project: "b", status: "succeeded", ageMs: AGE.daysAgo(1, 5) },
  { key: "failed-b", project: "b", status: "failed", ageMs: AGE.daysAgo(3, 5), dueInDays: -1 },
  { key: "review-b", project: "b", status: "waiting_for_review", ageMs: AGE.daysAgo(20, 5) },
];

function dateGroup(ageMs: number): JobsListDateGroup {
  if (ageMs < DAY_MS) return "today";
  if (ageMs < 2 * DAY_MS) return "yesterday";
  if (ageMs <= 7 * DAY_MS) return "previousWeek";
  return "older";
}

async function insertProject(input: {
  organizationId: string;
  teamId: string;
  name: string;
  createdByUserId: string;
}) {
  const id = `project_${randomUUID()}`;
  await db.insert(schema.projects).values({
    id,
    organizationId: input.organizationId,
    teamId: input.teamId,
    createdByUserId: input.createdByUserId,
    name: input.name,
    description: "",
    translationContext: "",
    sourceLocale: "en-US",
    targetLocales: ["fr-FR", "de-DE"],
  });
  return id;
}

/**
 * Seeds the admin's workspace with projects A (the default team) and B (a team of its own), ten
 * jobs over every status and date group, a job titled apart from its file, an open task in
 * project A that the admin may claim, and two more jobs on files: one started and one approved. Adds a translator to the default team, so they reach
 * project A only. The admin must have signed in once.
 */
export async function provisionJobsListFixture(admin: EmulatorIdentity): Promise<JobsListFixture> {
  const { organizationId, userId } = await localIds(admin);
  const defaultTeam = await ensureDefaultWorkspaceTeam(organizationId);
  const suffix = randomUUID().slice(0, 8);
  const otherTeamId = await createTeam(organizationId, `Jobs list B ${suffix}`);
  const projectA = { id: "", name: `Jobs list A ${suffix}` };
  const projectB = { id: "", name: `Jobs list B ${suffix}` };
  projectA.id = await insertProject({
    organizationId,
    teamId: defaultTeam.id,
    name: projectA.name,
    createdByUserId: userId,
  });
  projectB.id = await insertProject({
    organizationId,
    teamId: otherTeamId,
    name: projectB.name,
    createdByUserId: userId,
  });
  const projectIds = { a: projectA.id, b: projectB.id };

  const now = Date.now();
  const jobs: SeededListJob[] = [];
  async function seedJob(input: {
    title: string;
    project: "a" | "b";
    status: JobsListStatus;
    ageMs: number;
    dueInDays?: number;
    language?: string;
    unassigned?: boolean;
    file?: SeededFile;
    openTask?: boolean;
    progress?: JobProgress;
  }) {
    const language = input.language ?? "fr-FR";
    const hasOwner = !input.openTask && !input.unassigned;
    const id = `job_${randomUUID()}`;
    const updatedAt = new Date(now - input.ageMs);
    await insertJobs(db, {
      values: {
        id,
        organizationId,
        projectId: projectIds[input.project],
        createdByUserId: userId,
        ...(input.openTask
          ? { ownerUserId: null, assigneeType: null, assignmentMode: "claim" as const }
          : hasOwner
            ? { ownerUserId: userId, assigneeType: "user" as const }
            : { ownerUserId: null, assigneeType: null }),
        kind: input.openTask ? "proofread" : "translation",
        status: input.status,
        createdAt: updatedAt,
        updatedAt,
        ...(input.dueInDays === undefined
          ? {}
          : { dueAt: new Date(now + input.dueInDays * DAY_MS) }),
        inputPayload: {
          ...(input.file ? { sourceFileId: input.file.storedFileId } : {}),
          sourceLocale: "en-US",
          targetLocales: [language],
          metadata: {
            title: input.title,
            ...(input.file ? { sourcePath: input.file.sourcePath } : {}),
            ...(input.openTask ? { workflowTaskStep: "edit" } : {}),
          },
        },
      },
    });
    if (input.file) {
      await db.insert(schema.translationJobDetails).values({
        jobId: id,
        type: "file",
        sourceFileVersionId: input.file.versionId,
      });
    }
    const job: SeededListJob = {
      id,
      title: input.title,
      project: input.project,
      status: input.status,
      group: dateGroup(input.ageMs),
      updatedAt,
      language,
      hasOwner,
      dueInDays: input.dueInDays,
      progress: input.progress,
    };
    jobs.push(job);
    return job;
  }

  for (const spec of JOB_SPECS) {
    await seedJob({ ...spec, title: `Jobs list ${spec.key} ${suffix}` });
  }

  const projectARef = { organizationId, projectId: projectA.id };
  const titledFileName = `checkout-${suffix}.json`;
  const titledFile = await seedSourceFile(projectARef, `locales/${titledFileName}`, [
    { key: "cart.checkout", sourceText: `Checkout ${suffix}` },
  ]);
  const titledFileJob = await seedJob({
    title: `Spring launch ${suffix}`,
    project: "a",
    status: "queued",
    ageMs: AGE.daysAgo(1, 10),
    file: titledFile,
    progress: "not_started",
  });

  const openTaskFile = await seedSourceFile(projectARef, `locales/open-task-${suffix}.json`, [
    { key: "home.title", sourceText: `Welcome ${suffix}`, text: `Bienvenue ${suffix}` },
  ]);
  const openTask = await seedJob({
    title: `Jobs list open task ${suffix}`,
    project: "a",
    status: "waiting_for_review",
    ageMs: AGE.daysAgo(3, 10),
    file: openTaskFile,
    openTask: true,
    progress: "to_review",
  });
  await db
    .insert(schema.jobAudienceEntries)
    .values({ organizationId, jobId: openTask.id, kind: "user", userId, position: 0 });

  const startedFile = await seedSourceFile(projectARef, `locales/started-${suffix}.json`, [
    { key: "form.save", sourceText: "Save the changes", text: "Enregistrer" },
    { key: "form.cancel", sourceText: "Cancel" },
    { key: "form.address", sourceText: "Choose another delivery address" },
  ]);
  const comment = {
    organizationId,
    projectId: projectA.id,
    translationKeyId: startedFile.keyIds["form.save"]!,
    targetLocale: "fr-FR",
    authorUserId: userId,
  };
  await db.insert(schema.projectTranslationComments).values([
    { ...comment, text: "Is this the right tone?" },
    { ...comment, text: "Fixed the typo.", resolvedAt: new Date(now) },
  ]);
  const startedJob = await seedJob({
    title: `Jobs list started ${suffix}`,
    project: "a",
    status: "waiting_for_review",
    ageMs: AGE.today(5),
    file: startedFile,
    progress: "translating",
  });
  const approvedFile = await seedSourceFile(projectARef, `locales/approved-${suffix}.json`, [
    { key: "nav.home", sourceText: "Home page", text: "Accueil", status: "approved" },
  ]);
  await seedJob({
    title: `Jobs list approved ${suffix}`,
    project: "a",
    status: "succeeded",
    ageMs: AGE.today(6),
    file: approvedFile,
    progress: "done",
  });

  const translator = await provisionWorkspaceMember(admin, "translator");
  const translatorIds = await localIds(translator);
  await ensureDefaultWorkspaceTeamMembership({ organizationId, userId: translatorIds.userId });

  jobs.sort((left, right) => right.updatedAt.getTime() - left.updatedAt.getTime());
  return {
    projectA,
    projectB,
    jobs,
    titledFileJob,
    titledFileName,
    openTask,
    startedJob,
    translator,
  };
}
