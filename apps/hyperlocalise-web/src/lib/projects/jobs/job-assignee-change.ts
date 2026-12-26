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
