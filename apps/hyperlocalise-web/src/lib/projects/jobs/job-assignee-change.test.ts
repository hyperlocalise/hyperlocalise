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
import { describe, expect, it } from "vite-plus/test";

import { assignmentChanged, type JobAssignment } from "./job-assignee-change";

const TEAM = { kind: "team", userId: null, teamId: "team-1" };
const unclaimedWithTeam: JobAssignment = {
  ownerUserId: null,
  assigneeType: null,
  audience: [TEAM],
};

describe("assignmentChanged", () => {
  it("is false when a task waiting on a team is given to that team again", () => {
    expect(assignmentChanged(unclaimedWithTeam, unclaimedWithTeam)).toBe(false);
  });

  it("is true when a task someone claimed goes back to its team", () => {
    expect(
      assignmentChanged(
        { ownerUserId: "user-1", assigneeType: "user", audience: [TEAM] },
        unclaimedWithTeam,
      ),
    ).toBe(true);
  });

  it("is true when a task goes to another team", () => {
    expect(
      assignmentChanged(unclaimedWithTeam, {
        ...unclaimedWithTeam,
        audience: [{ ...TEAM, teamId: "team-2" }],
      }),
    ).toBe(true);
  });

  it("is true when an agent is taken off a job", () => {
    expect(
      assignmentChanged(
        { ownerUserId: null, assigneeType: "agent", audience: [] },
        { ownerUserId: null, assigneeType: null, audience: [] },
      ),
    ).toBe(true);
  });

  it("is true when a job goes to another person, and false for the same one", () => {
    const before: JobAssignment = { ownerUserId: "user-1", assigneeType: "user", audience: [] };
    expect(assignmentChanged(before, { ...before, ownerUserId: "user-2" })).toBe(true);
    expect(assignmentChanged(before, before)).toBe(false);
  });
});
