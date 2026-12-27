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

import type { JobAssignee } from "@/lib/job-events/job-events-contract";

/** Who has a job, or who may take it. */
export type JobAssignment = {
  ownerUserId: string | null;
  assigneeType: "user" | "agent" | null;
  /** The task's audience: who may claim it, in order. */
  audience: readonly { kind: string; userId: string | null; teamId: string | null }[];
};

function sameAudience(before: JobAssignment["audience"], after: JobAssignment["audience"]) {
  return (
    before.length === after.length &&
    before.every(
      (entry, index) =>
        entry.kind === after[index]!.kind &&
        entry.userId === after[index]!.userId &&
        entry.teamId === after[index]!.teamId,
    )
  );
}

/**
 * Whether an edit changed who has the job: its person, whether an agent has it, or who may claim
 * it. Giving a task to the team it is already waiting on, unclaimed, changes nothing.
 */
export function assignmentChanged(before: JobAssignment, after: JobAssignment): boolean {
  return (
    before.ownerUserId !== after.ownerUserId ||
    before.assigneeType !== after.assigneeType ||
    !sameAudience(before.audience, after.audience)
  );
}

/** Who has the job, as its Activity keeps it. `null` is nobody. */
export function jobAssignee(assignment: JobAssignment): JobAssignee | null {
  if (assignment.ownerUserId) return { kind: "user", userId: assignment.ownerUserId };
  if (assignment.assigneeType === "agent") return { kind: "agent" };
  const userIds = assignment.audience.flatMap(({ userId }) => (userId ? [userId] : []));
  const teamIds = assignment.audience.flatMap(({ teamId }) => (teamId ? [teamId] : []));
  if (userIds.length + teamIds.length === 0) return null;
  return {
    kind: "audience",
    ...(userIds.length > 0 ? { userIds } : {}),
    ...(teamIds.length > 0 ? { teamIds } : {}),
  };
}
