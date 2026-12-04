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
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import type { ApiAuthContext } from "@/api/auth/workos";
import { encodeProviderProjectId } from "@/lib/providers/jobs/tms-provider-resource-id";

const dbSelectMock = vi.fn();
const getTmsProviderLiveProjectMock = vi.fn();

// The grant helpers read the full schema; these tests mock only part of it.
vi.mock("@/lib/projects/access/project-grant-scope", () => ({
  projectGrantVisibilitySql: vi.fn(() => ({})),
  resolveProjectAccessLevel: vi.fn(async () => ({ kind: "full" })),
}));

vi.mock("@/lib/database/client", () => ({
  db: {
    select: dbSelectMock,
  },
  schema: {
    projects: {
      id: "id",
      organizationId: "organization_id",
      teamId: "team_id",
      source: "source",
    },
    teams: {
      id: "id",
      organizationId: "organization_id",
    },
    teamMemberships: {
      teamId: "team_id",
      userId: "user_id",
    },
    glossaries: {
      id: "id",
      organizationId: "organization_id",
      createdByUserId: "created_by_user_id",
      controlLevel: "control_level",
    },
    projectGlossaries: {
      glossaryId: "glossary_id",
      projectId: "project_id",
    },
    memories: {
      id: "id",
      organizationId: "organization_id",
    },
  },
}));

vi.mock("@/lib/teams/default-workspace-team", () => ({
  backfillOrganizationProjectTeams: vi.fn(),
}));

vi.mock("@/lib/providers/jobs/tms-provider-live", () => ({
  getTmsProviderLiveProject: (...args: unknown[]) => getTmsProviderLiveProjectMock(...args),
}));

vi.mock("@/api/auth/policy", () => ({
  hasCapability: (role: string, capability: string) => {
    if (capability === "teams:write") {
      return role === "admin" || role === "localization_manager";
    }
    return true;
  },
}));

function createAuthContext(role: "admin" | "member" = "admin"): ApiAuthContext {
  const organization = {
    workosOrganizationId: "workos_org_1",
    localOrganizationId: "org_1",
    name: "Test Organization",
    slug: null,
    membership: {
      workosMembershipId: null,
      role,
      accessSource: "direct",
    },
  };

  return {
    user: {
      workosUserId: "workos_user_1",
      localUserId: "user_1",
      email: "user@example.com",
    },
    organizations: [organization],
    organization,
    activeOrganization: organization,
    membership: organization.membership,
    activeTeam: null,
    capabilities: [],
  } as ApiAuthContext;
}

/**
 * Chainable select mock that supports both:
 * - `.from().where().limit()` (project / backfill lookups)
 * - `.from().innerJoin().where()` (team membership lookups)
 *
 * Each `db.select()` consumes the next queued row set so tests can simulate
 * backfill → visible teams → team-scoped project lookup sequences.
 */
function mockSelectQueue(rowSets: unknown[][]) {
  let callIndex = 0;
  dbSelectMock.mockImplementation(() => {
    const rows = rowSets[callIndex++] ?? [];
    const builder = Promise.resolve(rows) as Promise<unknown[]> & {
      from: ReturnType<typeof vi.fn>;
      innerJoin: ReturnType<typeof vi.fn>;
      leftJoin: ReturnType<typeof vi.fn>;
      where: ReturnType<typeof vi.fn>;
      limit: ReturnType<typeof vi.fn>;
    };
    builder.from = vi.fn(() => builder);
    builder.innerJoin = vi.fn(() => builder);
    builder.leftJoin = vi.fn(() => builder);
    builder.where = vi.fn(() => builder);
    builder.limit = vi.fn(async () => rows);
    return builder;
  });
}

describe("canAccessGlossary", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.resetModules();
  });

  it("does not bypass database access for CrowdIn glossary ids", async () => {
    mockSelectQueue([[{ id: "crowdin:glossary:718373" }]]);

    const { canAccessGlossary } = await import("./team-access");
    const result = await canAccessGlossary(createAuthContext(), "crowdin:glossary:718373");

    expect(result).toEqual({ id: "crowdin:glossary:718373" });
    expect(dbSelectMock).toHaveBeenCalled();
  });

  it("allows a creator to access an unattached glossary", async () => {
    mockSelectQueue([[], [{ id: "team_1" }], [{ id: "project_1" }], [{ id: "glossary_1" }]]);

    const { canAccessGlossary } = await import("./team-access");
    const result = await canAccessGlossary(createAuthContext("member"), "glossary_1");

    expect(result).toEqual({ id: "glossary_1" });
    expect(dbSelectMock).toHaveBeenCalledTimes(4);
  });

  it("uses the no-project org/creator scope when the member has no accessible projects", async () => {
    // backfill → visible teams → accessible projects → glossary lookup
    mockSelectQueue([[], [], [], [{ id: "glossary_org" }]]);

    const { canAccessGlossary } = await import("./team-access");
    const result = await canAccessGlossary(createAuthContext("member"), "glossary_org");

    expect(result).toEqual({ id: "glossary_org" });
    expect(dbSelectMock).toHaveBeenCalledTimes(4);
  });

  it("denies glossaries outside the no-project org/creator scope", async () => {
    mockSelectQueue([[], [], [], []]);

    const { canAccessGlossary } = await import("./team-access");
    const result = await canAccessGlossary(createAuthContext("member"), "glossary_team_only");

    expect(result).toBeNull();
    expect(dbSelectMock).toHaveBeenCalledTimes(4);
  });
});

describe("canAccessMemory", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.resetModules();
  });

  it("rejects live provider memory ids before database lookup", async () => {
    const { canAccessMemory } = await import("./team-access");
    const result = await canAccessMemory(createAuthContext(), "smartling:tm:tm-42");

    expect(result).toBeNull();
    expect(dbSelectMock).not.toHaveBeenCalled();
  });
});

describe("canAccessProject", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.resetModules();
  });

  it("allows live-only external TMS projects when no local projects row exists", async () => {
    const projectId = encodeProviderProjectId({
      providerKind: "crowdin",
      externalProjectId: "902807",
    });

    // backfill check → no visible teams → team-scoped project miss
    mockSelectQueue([[], [], []]);
    getTmsProviderLiveProjectMock.mockResolvedValueOnce({
      id: projectId,
      name: "HL-Test",
    });

    const { canAccessProject } = await import("./team-access");
    const result = await canAccessProject(createAuthContext("member"), projectId);

    expect(getTmsProviderLiveProjectMock).toHaveBeenCalledWith("org_1", "902807", {
      actorUserId: "user_1",
    });
    expect(result).toEqual({ id: projectId });
  });

  it("allows live external TMS projects even when materialized outside the member's teams", async () => {
    const projectId = encodeProviderProjectId({
      providerKind: "crowdin",
      externalProjectId: "902807",
    });

    // Member belongs to a team, but the team-scoped project query still misses
    // (materialized row lives on another team). Live TMS must authorize instead.
    mockSelectQueue([
      [], // backfill: no null-team projects
      [{ id: "team_alpha" }], // visible teams for the member
      [], // team-scoped ownedProjectWhere filters the project out
    ]);
    getTmsProviderLiveProjectMock.mockResolvedValueOnce({
      id: projectId,
      name: "HL-Test",
    });

    const { canAccessProject } = await import("./team-access");
    const result = await canAccessProject(createAuthContext("member"), projectId);

    expect(dbSelectMock).toHaveBeenCalledTimes(3);
    expect(getTmsProviderLiveProjectMock).toHaveBeenCalledWith("org_1", "902807", {
      actorUserId: "user_1",
    });
    expect(result).toEqual({ id: projectId });
  });

  it("denies external TMS projects the live provider does not return", async () => {
    const projectId = encodeProviderProjectId({
      providerKind: "crowdin",
      externalProjectId: "902807",
    });

    mockSelectQueue([[], [], []]);
    getTmsProviderLiveProjectMock.mockResolvedValueOnce(null);

    const { canAccessProject } = await import("./team-access");
    const result = await canAccessProject(createAuthContext("member"), projectId);

    expect(result).toBeNull();
  });
});

describe("canUseUnscopedStoredFileAsJobSource", () => {
  it("allows project-bound files and uploader-only unscoped files", async () => {
    const { canUseUnscopedStoredFileAsJobSource } = await import("./team-access");

    expect(
      canUseUnscopedStoredFileAsJobSource({
        projectId: "project_1",
        createdByUserId: "user_other",
        actorUserId: "user_translator",
      }),
    ).toBe(true);
    expect(
      canUseUnscopedStoredFileAsJobSource({
        projectId: null,
        createdByUserId: "user_translator",
        actorUserId: "user_translator",
      }),
    ).toBe(true);
    expect(
      canUseUnscopedStoredFileAsJobSource({
        projectId: null,
        createdByUserId: null,
        actorUserId: "user_translator",
      }),
    ).toBe(true);
    expect(
      canUseUnscopedStoredFileAsJobSource({
        projectId: null,
        createdByUserId: "user_uploader",
        actorUserId: "user_translator",
      }),
    ).toBe(false);
  });
});
