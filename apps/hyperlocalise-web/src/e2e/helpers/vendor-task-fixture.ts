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

import { eq, inArray } from "drizzle-orm";

import { db, schema } from "@/lib/database/client";
import { updateJobs } from "@/lib/job-change-events/job-writes";
import { ensureDefaultWorkspaceTeam } from "@/lib/teams/default-workspace-team";

import { seedPostEditTask, seedSourceFile } from "./content-editor-fixture";
import type { EmulatorIdentity } from "./emulator-identity";
import { localIds } from "./library-fixture";

export type VendorTaskFixture = {
  organizationSlug: string;
  projectId: string;
  projectName: string;
  /** The open post-edit task given to the person, on `sourcePath` in French. */
  taskId: string;
  taskTitle: string;
  sourcePath: string;
  sourceTexts: [string, string];
  /** A second file of the same project, with one string, that the task does not cover. */
  otherSourcePath: string;
};

/**
 * Puts the person in a new vendor team of their workspace, which shuts them out of everything but
 * their own tasks. The person must have signed in once, so their local rows exist.
 */
export async function joinVendorTeam(identity: EmulatorIdentity) {
  const [organization] = await db
    .select({ id: schema.organizations.id })
    .from(schema.organizations)
    .where(eq(schema.organizations.slug, identity.organizationSlug))
    .limit(1);
  const [user] = await db
    .select({ id: schema.users.id })
    .from(schema.users)
    .where(eq(schema.users.workosUserId, identity.workosUserId))
    .limit(1);
  if (!organization || !user) {
    throw new Error(`E2E workspace or user not found for ${identity.organizationSlug}`);
  }
  const [team] = await db
    .insert(schema.teams)
    .values({
      organizationId: organization.id,
      slug: `vendor-${randomUUID().slice(0, 8)}`,
      name: "Vendor E2E",
      isVendor: true,
    })
    .returning({ id: schema.teams.id });
  await db.delete(schema.teamMemberships).where(eq(schema.teamMemberships.userId, user.id));
  await db
    .insert(schema.teamMemberships)
    .values({ teamId: team!.id, userId: user.id, role: "member" });
}

/**
 * Seeds a project with two files and gives the signed-in person an open post-edit task on the
 * first one, in French. The person must have signed in once, so their local rows exist.
 */
export async function provisionVendorTaskFixture(
  identity: EmulatorIdentity,
): Promise<VendorTaskFixture> {
  const [organization] = await db
    .select({ id: schema.organizations.id, slug: schema.organizations.slug })
    .from(schema.organizations)
    .where(eq(schema.organizations.slug, identity.organizationSlug))
    .limit(1);
  const [user] = await db
    .select({ id: schema.users.id })
    .from(schema.users)
    .where(eq(schema.users.workosUserId, identity.workosUserId))
    .limit(1);
  if (!organization?.slug || !user) {
    throw new Error(`E2E workspace or user not found for ${identity.organizationSlug}`);
  }

  const team = await ensureDefaultWorkspaceTeam(organization.id);
  const suffix = randomUUID().slice(0, 8);
  const projectId = `project_${randomUUID()}`;
  const projectName = `Vendor E2E ${suffix}`;
  await db.insert(schema.projects).values({
    id: projectId,
    organizationId: organization.id,
    teamId: team.id,
    name: projectName,
    description: "",
    translationContext: "",
    sourceLocale: "en-US",
    targetLocales: ["fr-FR", "de-DE"],
  });

  const sourcePath = `locales/vendor-${suffix}.json`;
  const otherSourcePath = `locales/other-${suffix}.json`;
  const sourceTexts: [string, string] = [`Welcome back ${suffix}`, `Sign out ${suffix}`];
  const project = { organizationId: organization.id, projectId };
  // A machine translation waiting for a person, as a post-edit task has: the editor opens on the
  // strings that need review.
  const machineTranslated = (key: string, sourceText: string) => ({
    key,
    sourceText,
    text: `MT ${sourceText}`,
  });
  const file = await seedSourceFile(project, sourcePath, [
    machineTranslated("home.welcome", sourceTexts[0]),
    machineTranslated("home.signOut", sourceTexts[1]),
  ]);
  await seedSourceFile(project, otherSourcePath, [
    machineTranslated("secret.plan", `Not for the vendor ${suffix}`),
  ]);

  const taskTitle = `Post-edit: vendor-${suffix}.json`;
  const taskId = await seedPostEditTask(project, { ownerUserId: user.id, file, title: taskTitle });

  return {
    organizationSlug: organization.slug,
    projectId,
    projectName,
    taskId,
    taskTitle,
    sourcePath,
    sourceTexts,
    otherSourcePath,
  };
}

/**
 * Makes the person the manager of a new vendor team of their workspace, and puts them in no other
 * team, as an admin does on the team's page. The person must exist locally: provisioned as a member,
 * or signed in once.
 */
export async function makeVendorTeamManager(identity: EmulatorIdentity) {
  const { organizationId, userId } = await localIds(identity);
  const name = `Vendor E2E ${randomUUID().slice(0, 8)}`;
  const [team] = await db
    .insert(schema.teams)
    .values({ organizationId, slug: `vendor-${randomUUID().slice(0, 8)}`, name, isVendor: true })
    .returning({ id: schema.teams.id });
  await db.delete(schema.teamMemberships).where(eq(schema.teamMemberships.userId, userId));
  await db.insert(schema.teamMemberships).values({ teamId: team!.id, userId, role: "manager" });
  return { teamId: team!.id, name };
}

/** Moves people to a vendor team, out of every other team. They must have signed in once. */
export async function moveToVendorTeam(teamId: string, userIds: readonly string[]) {
  await db
    .delete(schema.teamMemberships)
    .where(inArray(schema.teamMemberships.userId, [...userIds]));
  await db
    .insert(schema.teamMemberships)
    .values(userIds.map((userId) => ({ teamId, userId, role: "member" as const })));
}

export type TeamTaskFixture = {
  projectId: string;
  taskId: string;
  taskTitle: string;
  sourcePath: string;
  sourceText: string;
};

/**
 * Seeds a project in the workspace's default team with one file, and an open post-edit task on
 * it, in French, given to a vendor team and handed to no one yet. The admin must have signed in.
 */
export async function provisionTeamTaskFixture(
  admin: EmulatorIdentity,
  teamId: string,
): Promise<TeamTaskFixture> {
  const { organizationId, userId } = await localIds(admin);
  const team = await ensureDefaultWorkspaceTeam(organizationId);
  const suffix = randomUUID().slice(0, 8);
  const projectId = `project_${randomUUID()}`;
  await db.insert(schema.projects).values({
    id: projectId,
    organizationId,
    teamId: team.id,
    name: `Team task E2E ${suffix}`,
    description: "",
    translationContext: "",
    sourceLocale: "en-US",
    targetLocales: ["fr-FR"],
  });

  const project = { organizationId, projectId };
  const sourcePath = `locales/team-${suffix}.json`;
  const sourceText = `Checkout ${suffix}`;
  const file = await seedSourceFile(project, sourcePath, [
    { key: "cart.checkout", sourceText, text: `MT ${sourceText}` },
  ]);
  const taskTitle = `Post-edit: team-${suffix}.json`;
  // Seeded with an owner, then given to the team with none, as the team's tasks start out.
  const taskId = await seedPostEditTask(project, { ownerUserId: userId, file, title: taskTitle });
  await updateJobs(db, {
    set: { ownerUserId: null, assigneeType: null },
    where: eq(schema.jobs.id, taskId),
  });
  await db
    .insert(schema.jobAudienceEntries)
    .values({ organizationId, jobId: taskId, kind: "team", teamId, position: 0 });
  return { projectId, taskId, taskTitle, sourcePath, sourceText };
}

/** Who owns a task now, by local user id, or null when nobody does. */
export async function readTaskOwner(taskId: string) {
  const [job] = await db
    .select({ ownerUserId: schema.jobs.ownerUserId })
    .from(schema.jobs)
    .where(eq(schema.jobs.id, taskId));
  return job?.ownerUserId ?? null;
}
