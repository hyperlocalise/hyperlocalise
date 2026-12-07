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
import type {
  JobTemplateAssignment,
  JobTemplateAudienceRow,
  JobTemplateResolvedAssignment,
} from "./job-template-types";

export type JobTemplateAssignmentMode = JobTemplateAssignment["mode"];
export type JobTemplateAutoStrategy = "least_busy" | "round_robin" | "first";
type AudienceRoles = NonNullable<JobTemplateAudienceRow["roles"]>;

/** One person or team row while it is being edited; `id` is empty until one is picked. */
export type JobTemplateAudienceDraftRow = {
  key: string;
  kind: "user" | "team";
  id: string;
  /** Kept from a saved row; the editor does not change them. */
  roles?: AudienceRoles;
};

/**
 * Who does a step, as the editor holds it. Every mode's fields are kept, so switching modes and
 * back does not lose a picked person or audience.
 */
export type JobTemplateAssignmentDraft = {
  mode: JobTemplateAssignmentMode;
  workosUserId: string;
  audience: JobTemplateAudienceDraftRow[];
  strategy: JobTemplateAutoStrategy;
};

export type JobTemplateAssignmentDraftError = "person_required" | "audience_required";

export function newDraftKey(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2);
}

export function emptyAssignmentDraft(
  mode: JobTemplateAssignmentMode = "unassigned",
): JobTemplateAssignmentDraft {
  return { mode, workosUserId: "", audience: [], strategy: "least_busy" };
}

export function assignmentDraftFromAssignment(
  assignment: JobTemplateAssignment,
): JobTemplateAssignmentDraft {
  const draft = emptyAssignmentDraft(assignment.mode);
  switch (assignment.mode) {
    case "direct":
      return { ...draft, workosUserId: assignment.workosUserId };
    case "claim":
      return { ...draft, audience: assignment.audience.map(audienceDraftRow) };
    case "auto":
      return {
        ...draft,
        audience: assignment.audience.map(audienceDraftRow),
        strategy: assignment.strategy,
      };
    case "unassigned":
    case "at_apply":
      return draft;
  }
}

function audienceDraftRow(row: JobTemplateAudienceRow): JobTemplateAudienceDraftRow {
  return {
    key: newDraftKey(),
    kind: row.kind,
    id: row.kind === "user" ? row.workosUserId : row.teamId,
    ...(row.roles?.length ? { roles: row.roles } : {}),
  };
}

function audienceRow(row: JobTemplateAudienceDraftRow): JobTemplateAudienceRow {
  const roles = row.roles?.length ? { roles: row.roles } : {};
  return row.kind === "user"
    ? { kind: "user", workosUserId: row.id, ...roles }
    : { kind: "team", teamId: row.id, ...roles };
}

export type AssignmentFromDraftResult =
  | { ok: true; assignment: JobTemplateAssignment }
  | { ok: false; error: JobTemplateAssignmentDraftError };

/** The saved assignment for a draft, or what is missing. Rows with nobody picked are dropped. */
export function assignmentFromDraft(draft: JobTemplateAssignmentDraft): AssignmentFromDraftResult {
  switch (draft.mode) {
    case "direct":
      return draft.workosUserId
        ? { ok: true, assignment: { mode: "direct", workosUserId: draft.workosUserId } }
        : { ok: false, error: "person_required" };
    case "claim":
    case "auto": {
      const seen = new Set<string>();
      const audience = draft.audience
        .filter((row) => row.id)
        .filter((row) => {
          const key = `${row.kind}:${row.id}`;
          if (seen.has(key)) return false;
          seen.add(key);
          return true;
        })
        .map(audienceRow);
      if (audience.length === 0) return { ok: false, error: "audience_required" };
      return {
        ok: true,
        assignment:
          draft.mode === "claim"
            ? { mode: "claim", audience }
            : { mode: "auto", audience, strategy: draft.strategy },
      };
    }
    case "unassigned":
      return { ok: true, assignment: { mode: "unassigned" } };
    case "at_apply":
      return { ok: true, assignment: { mode: "at_apply" } };
  }
}

export type ResolvedAssignmentFromDraftResult =
  | { ok: true; assignment: JobTemplateResolvedAssignment }
  | { ok: false; error: JobTemplateAssignmentDraftError };

/** As `assignmentFromDraft`, for an assignment given when applying, which can't be `at_apply`. */
export function resolvedAssignmentFromDraft(
  draft: JobTemplateAssignmentDraft,
): ResolvedAssignmentFromDraftResult {
  if (draft.mode === "at_apply") {
    return resolvedAssignmentFromDraft({ ...draft, mode: "unassigned" });
  }
  const result = assignmentFromDraft(draft);
  if (!result.ok) return result;
  const { assignment } = result;
  if (assignment.mode === "at_apply") return { ok: true, assignment: { mode: "unassigned" } };
  return { ok: true, assignment };
}
