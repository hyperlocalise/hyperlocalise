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
vi.mock("@/lib/flags/external-tms-access", () => import("@/lib/flags/external-tms-access.fixture"));

import "dotenv/config";

import { testClient } from "hono/testing";
import { afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test";

import * as policy from "@/api/auth/policy";
import { app } from "@/api/app";
import type { AppType } from "@/api/typed-app";
import { err, ok } from "@/lib/primitives/result/results";
import { TmsProviderLiveError } from "@/lib/providers/jobs/tms-provider-live-error";
import * as tmsProviderLive from "@/lib/providers/jobs/tms-provider-live-job-files";
import type { TmsProviderLiveFileDetail } from "@/lib/providers/jobs/tms-provider-live-job-files";
import { createProviderCredentialTestFixture } from "../provider-credential/provider-credential.fixture";

const {
  resolveApiAuthContextFromSessionMock,
  getTmsProviderLiveJobDetailMock,
  listTmsProviderLiveJobFilesMock,
} = vi.hoisted(() => ({
  resolveApiAuthContextFromSessionMock: vi.fn(
    (options) =>
      globalThis.__resolveTestApiAuthContextFromSession?.(options) ??
      globalThis.__testApiAuthContext ??
      null,
  ),
  getTmsProviderLiveJobDetailMock: vi.fn(),
  listTmsProviderLiveJobFilesMock: vi.fn(),
}));

vi.mock("@/api/auth/workos-session", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/api/auth/workos-session")>();
  return {
    ...actual,
    resolveApiAuthContextFromSession: resolveApiAuthContextFromSessionMock,
  };
});

vi.mock("workflow/api", () => ({
  start: vi.fn(async () => ({ runId: "wrun_provider_sync_test" })),
}));

vi.mock("@/lib/providers/jobs/tms-provider-live-job-files", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/lib/providers/jobs/tms-provider-live-job-files")>();
  return {
    ...actual,
    getTmsProviderLiveJobDetail: (...args: unknown[]) => getTmsProviderLiveJobDetailMock(...args),
    listTmsProviderLiveJobFiles: (...args: unknown[]) => listTmsProviderLiveJobFilesMock(...args),
  };
});

const client = testClient<AppType>(app);
const fixture = createProviderCredentialTestFixture(client);

describe("tmsProviderRoutes", () => {
  beforeAll(async () => {
    await import("@/lib/database/client").then(({ db }) => db.$client.query("select 1"));
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    vi.clearAllMocks();
    vi.unstubAllGlobals();
    await fixture.cleanup();
  });

  it("returns 404 when no active TMS provider is connected", async () => {
    const identity = fixture.createWorkosIdentityWithRole("admin");
    const headers = await fixture.authHeadersFor(identity);

    const response = await client.api.orgs[":organizationSlug"]["tms-provider"].connection.$get(
      {
        param: { organizationSlug: identity.organization.slug ?? "missing" },
      },
      { headers },
    );

    expect(response.status).toBe(404);
  });

  it("lets a view-only member see which TMS is connected", async () => {
    const identity = fixture.createWorkosIdentityWithRole("member");
    const headers = await fixture.authHeadersFor(identity);

    const response = await client.api.orgs[":organizationSlug"]["tms-provider"].connection.$get(
      {
        param: { organizationSlug: identity.organization.slug ?? "missing" },
      },
      { headers },
    );

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: "no_active_tms_provider" });
  });

  it("returns live job file detail for a provider task", async () => {
    const identity = fixture.createWorkosIdentityWithRole("admin");
    const headers = await fixture.authHeadersFor(identity);
    const organizationId = globalThis.__testApiAuthContext!.organization.localOrganizationId;

    const fileDetail: TmsProviderLiveFileDetail = {
      sourcePath: "locales/en.json",
      filename: "en.json",
      provider: {
        kind: "crowdin" as const,
        resourceType: "file" as const,
        externalProjectId: "902807",
        externalResourceId: "12",
        externalUrl: "https://crowdin.com/file/12",
        syncState: "synced" as const,
        sourceLocale: "en",
        targetLocales: ["fr"],
        localeReadiness: {},
        revision: "1",
        format: "json",
        lastSyncedAt: "2026-06-01T10:00:00.000Z",
      },
      versions: [
        {
          id: "provider-live:crowdin:902807:12",
          origin: "provider" as const,
          sourcePath: "locales/en.json",
          sourceHash: null,
          revision: "1",
          commitSha: null,
          workflowRunId: null,
          uploadedAt: "2026-06-01T10:00:00.000Z",
          storedFileId: null,
          filename: "en.json",
          contentType: "application/json",
          byteSize: 18,
          sha256: null,
          metadata: {},
          content: { text: '{"hello":"world"}' },
        },
      ],
      jobsByLocale: [],
      providerJobsByLocale: [],
    };

    const getJobFileDetail = vi
      .spyOn(tmsProviderLive, "getTmsProviderLiveJobFileDetail")
      .mockResolvedValue(ok(fileDetail));

    const response = await client.api.orgs[":organizationSlug"]["tms-provider"].jobs[
      ":encodedJobId"
    ].files.detail.$get(
      {
        param: {
          organizationSlug: identity.organization.slug ?? "missing",
          encodedJobId: "ext:crowdin:902807:99",
        },
        query: { sourcePath: "locales/en.json" },
      },
      { headers },
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ file: fileDetail });
    expect(getJobFileDetail).toHaveBeenCalledWith(
      organizationId,
      "ext:crowdin:902807:99",
      "locales/en.json",
      { actorUserId: expect.any(String) },
    );
  });

  it("returns 404 when live job file detail is not found", async () => {
    const identity = fixture.createWorkosIdentityWithRole("admin");
    const headers = await fixture.authHeadersFor(identity);

    vi.spyOn(tmsProviderLive, "getTmsProviderLiveJobFileDetail").mockResolvedValue(ok(null));

    const response = await client.api.orgs[":organizationSlug"]["tms-provider"].jobs[
      ":encodedJobId"
    ].files.detail.$get(
      {
        param: {
          organizationSlug: identity.organization.slug ?? "missing",
          encodedJobId: "ext:crowdin:902807:99",
        },
        query: { sourcePath: "locales/missing.json" },
      },
      { headers },
    );

    expect(response.status).toBe(404);
    await expect(response.json()).resolves.toEqual({ error: "file_not_found" });
  });

  it("answers with the TMS's error when the job's files can't be read", async () => {
    const identity = fixture.createWorkosIdentityWithRole("admin");
    const headers = await fixture.authHeadersFor(identity);

    vi.spyOn(tmsProviderLive, "getTmsProviderLiveJobFileDetail").mockResolvedValue(
      err(new TmsProviderLiveError("crowdin_auth_invalid", "Crowdin credentials are invalid.")),
    );

    const response = await client.api.orgs[":organizationSlug"]["tms-provider"].jobs[
      ":encodedJobId"
    ].files.detail.$get(
      {
        param: {
          organizationSlug: identity.organization.slug ?? "missing",
          encodedJobId: "ext:crowdin:902807:99",
        },
        query: { sourcePath: "locales/en.json" },
      },
      { headers },
    );

    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toMatchObject({ error: "crowdin_auth_invalid" });
  });

  it("returns 403 when reading live job file detail without jobs:read", async () => {
    const identity = fixture.createWorkosIdentityWithRole("admin");
    const headers = await fixture.authHeadersFor(identity);
    const originalHasCapability = policy.hasCapability;
    const hasCapabilitySpy = vi
      .spyOn(policy, "hasCapability")
      .mockImplementation((role, capability) => {
        if (capability === "jobs:read") {
          return false;
        }

        return originalHasCapability(role, capability);
      });

    const response = await client.api.orgs[":organizationSlug"]["tms-provider"].jobs[
      ":encodedJobId"
    ].files.detail.$get(
      {
        param: {
          organizationSlug: identity.organization.slug ?? "missing",
          encodedJobId: "ext:crowdin:902807:99",
        },
        query: { sourcePath: "locales/en.json" },
      },
      { headers },
    );

    expect(response.status).toBe(403);
    await expect(response.json()).resolves.toEqual({ error: "forbidden" });
    hasCapabilitySpy.mockRestore();
  });

  it("returns 400 when live job file detail query is invalid", async () => {
    const identity = fixture.createWorkosIdentityWithRole("admin");
    const headers = await fixture.authHeadersFor(identity);

    const response = await client.api.orgs[":organizationSlug"]["tms-provider"].jobs[
      ":encodedJobId"
    ].files.detail.$get(
      {
        param: {
          organizationSlug: identity.organization.slug ?? "missing",
          encodedJobId: "ext:crowdin:902807:99",
        },
        query: { sourcePath: "" },
      },
      { headers },
    );

    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({ error: "invalid_query" });
  });
});
