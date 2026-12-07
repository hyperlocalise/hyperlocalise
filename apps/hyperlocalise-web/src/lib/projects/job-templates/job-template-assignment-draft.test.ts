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

import {
  assignmentDraftFromAssignment,
  assignmentFromDraft,
  emptyAssignmentDraft,
  resolvedAssignmentFromDraft,
} from "./job-template-assignment-draft";
import type { JobTemplateAssignment } from "./job-template-types";

const TEAM_ID = "7d9f3c2e-0b8a-4a35-9d7e-1f2a3b4c5d6e";

describe("job template assignment drafts", () => {
  it("round-trips every saved mode", () => {
    const assignments: JobTemplateAssignment[] = [
      { mode: "direct", workosUserId: "user_mina" },
      { mode: "claim", audience: [{ kind: "team", teamId: TEAM_ID, roles: ["reviewer"] }] },
      {
        mode: "auto",
        audience: [{ kind: "user", workosUserId: "user_omar" }],
        strategy: "round_robin",
      },
      { mode: "unassigned" },
      { mode: "at_apply" },
    ];

    for (const assignment of assignments) {
      const result = assignmentFromDraft(assignmentDraftFromAssignment(assignment));
      expect(result).toEqual({ ok: true, assignment });
    }
  });

  it("asks for a person or an audience when one is missing", () => {
    expect(assignmentFromDraft(emptyAssignmentDraft("direct"))).toEqual({
      ok: false,
      error: "person_required",
    });
    expect(
      assignmentFromDraft({
        ...emptyAssignmentDraft("claim"),
        audience: [{ key: "a", kind: "team", id: "" }],
      }),
    ).toEqual({ ok: false, error: "audience_required" });
  });

  it("drops empty and repeated audience rows", () => {
    const result = assignmentFromDraft({
      ...emptyAssignmentDraft("claim"),
      audience: [
        { key: "a", kind: "team", id: TEAM_ID },
        { key: "b", kind: "team", id: "" },
        { key: "c", kind: "team", id: TEAM_ID },
        { key: "d", kind: "user", id: "user_mina" },
      ],
    });
    expect(result).toEqual({
      ok: true,
      assignment: {
        mode: "claim",
        audience: [
          { kind: "team", teamId: TEAM_ID },
          { kind: "user", workosUserId: "user_mina" },
        ],
      },
    });
  });

  it("keeps the other modes' picks while switching", () => {
    const draft = { ...emptyAssignmentDraft("direct"), workosUserId: "user_mina" };
    const switched = { ...draft, mode: "unassigned" as const };
    expect(assignmentFromDraft({ ...switched, mode: "direct" })).toEqual({
      ok: true,
      assignment: { mode: "direct", workosUserId: "user_mina" },
    });
  });

  it("never resolves to at_apply when applying", () => {
    expect(resolvedAssignmentFromDraft(emptyAssignmentDraft("at_apply"))).toEqual({
      ok: true,
      assignment: { mode: "unassigned" },
    });
  });
});
