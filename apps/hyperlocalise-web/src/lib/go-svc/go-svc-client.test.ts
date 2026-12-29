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
import { describe, expect, it, vi } from "vite-plus/test";

import { DEFAULT_GO_SVC_BASE_URL, GoSvcClient, GoSvcClientError } from "./go-svc-client";
import { GoSvcRequest, catPath, issueSheetPath, orgPath } from "./go-svc-request";

function clientWith(fetchMock: ReturnType<typeof vi.fn>, getAccessToken = () => "access-token") {
  return new GoSvcClient({
    getAccessToken,
    fetch: fetchMock as unknown as typeof fetch,
  });
}

describe("GoSvcClient", () => {
  it("calls the browser's fetch on nothing but window, which refuses anything else", async () => {
    const receivers: unknown[] = [];
    vi.stubGlobal("fetch", function (this: unknown) {
      receivers.push(this);
      return Promise.resolve(Response.json({ dictionaries: [], total: 0 }));
    });
    try {
      await new GoSvcClient({ getAccessToken: () => "access-token" }).dictionary.list("acme");
    } finally {
      vi.unstubAllGlobals();
    }
    expect(receivers).toHaveLength(1);
    expect([undefined, globalThis]).toContain(receivers[0]);
  });

  it("uses the AWS origin, Bearer access token, and no cookies", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      Response.json({
        dictionaries: [],
        total: 0,
      }),
    );
    const client = clientWith(fetchMock);

    await client.dictionary.list("acme / eu", {
      limit: 10,
      offset: 20,
      projectId: "project/a",
    });

    expect(fetchMock).toHaveBeenCalledOnce();
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(
      `${DEFAULT_GO_SVC_BASE_URL}/v1/orgs/acme%20%2F%20eu/dictionaries?limit=10&offset=20&projectId=project%2Fa`,
    );
    expect(init.method).toBe("GET");
    expect(init.credentials).toBe("omit");
    expect(new Headers(init.headers).get("authorization")).toBe("Bearer access-token");
    expect(new Headers(init.headers).get("cookie")).toBeNull();
  });

  it("applies a job template with its idempotency key, and previews one with dryRun", async () => {
    const application = { template: { id: "t1", revision: 1 }, chains: [], jobCount: 0 };
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ application }, { status: 201 }))
      .mockResolvedValueOnce(Response.json({ application }));
    const client = clientWith(fetchMock);
    const body = { projectId: "project_1", sourceFileIds: ["file_1"] };

    await client.jobTemplate.apply("acme", "t1", body, { idempotencyKey: "key-1" });
    await client.jobTemplate.apply("acme", "t1", body, { dryRun: true });

    const [applyUrl, applyInit] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(applyUrl).toBe(`${DEFAULT_GO_SVC_BASE_URL}/v1/orgs/acme/job-templates/t1/apply`);
    expect(applyInit.method).toBe("POST");
    expect(JSON.parse(applyInit.body as string)).toEqual(body);
    const headers = new Headers(applyInit.headers);
    expect(headers.get("idempotency-key")).toBe("key-1");
    expect(headers.get("authorization")).toBe("Bearer access-token");
    const [previewUrl, previewInit] = fetchMock.mock.calls[1] as [string, RequestInit];
    expect(previewUrl).toBe(
      `${DEFAULT_GO_SVC_BASE_URL}/v1/orgs/acme/job-templates/t1/apply?dryRun=true`,
    );
    expect(new Headers(previewInit.headers).get("idempotency-key")).toBeNull();
  });

  it("resolves a fresh access token for every request", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ teams: [] }))
      .mockResolvedValueOnce(Response.json({ teams: [] }));
    const getAccessToken = vi
      .fn()
      .mockResolvedValueOnce("first-token")
      .mockResolvedValueOnce("second-token");
    const client = clientWith(fetchMock, getAccessToken);

    await client.team.list("acme");
    await client.team.list("acme");

    expect(getAccessToken).toHaveBeenCalledTimes(2);
    expect(
      new Headers((fetchMock.mock.calls[0][1] as RequestInit).headers).get("authorization"),
    ).toBe("Bearer first-token");
    expect(
      new Headers((fetchMock.mock.calls[1][1] as RequestInit).headers).get("authorization"),
    ).toBe("Bearer second-token");
  });

  it("serializes JSON mutations and parses JSON responses", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      Response.json({
        team: {
          id: "team-1",
          organizationId: "org-1",
          slug: "reviewers",
          name: "Reviewers",
          createdAt: "2026-09-22T00:00:00.000Z",
          updatedAt: "2026-09-22T00:00:00.000Z",
        },
      }),
    );
    const client = clientWith(fetchMock);

    const result = await client.team.create("acme", {
      name: "Reviewers",
      slug: "reviewers",
    });

    expect(result.team.id).toBe("team-1");
    const init = fetchMock.mock.calls[0][1] as RequestInit;
    expect(init.method).toBe("POST");
    expect(new Headers(init.headers).get("content-type")).toBe("application/json");
    expect(init.body).toBe('{"name":"Reviewers","slug":"reviewers"}');
  });

  it("calls the native project branch routes with the branch name as one path segment", async () => {
    const branch = { id: "branch-1", name: "feature/checkout" };
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ branches: [], canManage: true }))
      .mockResolvedValueOnce(Response.json({ branches: [{ name: "main", title: null }] }))
      .mockResolvedValueOnce(Response.json({ branch }, { status: 201 }))
      .mockResolvedValueOnce(Response.json({ branch }))
      .mockResolvedValueOnce(Response.json({ branch }))
      .mockResolvedValueOnce(Response.json({ changes: [] }))
      .mockResolvedValueOnce(Response.json({ branch }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    const client = clientWith(fetchMock);

    await client.projectBranch.list("acme", "project-1");
    await client.projectBranch.pickerOptions("acme", "project-1");
    await client.projectBranch.createAndWait("acme", "project-1", {
      name: "feature/checkout",
      baseBranchName: "main",
    });
    await client.projectBranch.update("acme", "project-1", "feature/checkout", {
      isProtected: true,
    });
    await client.projectBranch.syncAndWait("acme", "project-1", "feature/checkout", {
      strategy: "use_base",
    });
    await client.projectBranch.previewMerge("acme", "project-1", "feature/checkout");
    await client.projectBranch.mergeAndWait("acme", "project-1", "feature/checkout", {
      strategy: "use_branch",
      propagateRemovals: true,
    });
    await client.projectBranch.delete("acme", "project-1", "feature/checkout");

    const base = `${DEFAULT_GO_SVC_BASE_URL}/v1/orgs/acme/projects/project-1`;
    const calls = fetchMock.mock.calls as Array<[string, RequestInit]>;
    expect(calls.map(([url, init]) => [init.method ?? "GET", url])).toEqual([
      ["GET", `${base}/branches`],
      ["GET", `${base}/files/branches`],
      ["POST", `${base}/branches`],
      ["PATCH", `${base}/branches/feature%2Fcheckout`],
      ["POST", `${base}/branches/feature%2Fcheckout/sync`],
      ["GET", `${base}/branches/feature%2Fcheckout/merge`],
      ["POST", `${base}/branches/feature%2Fcheckout/merge`],
      ["DELETE", `${base}/branches/feature%2Fcheckout`],
    ]);
    expect(JSON.parse(calls[6][1].body as string)).toEqual({
      strategy: "use_branch",
      propagateRemovals: true,
    });
  });

  it("lists, creates, reads, updates, and deletes native projects", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ projects: [] }))
      .mockResolvedValueOnce(Response.json({ project: { id: "project-1", name: "Website" } }))
      .mockResolvedValueOnce(Response.json({ project: { id: "project-1", name: "Website" } }))
      .mockResolvedValueOnce(Response.json({ project: { id: "project-1", name: "Docs" } }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(Response.json({ locales: [] }))
      .mockResolvedValueOnce(Response.json({ openJobCount: 2 }))
      .mockResolvedValueOnce(
        Response.json({
          contentEditorBehavior: {
            automaticallyGroupIdenticalStrings: false,
            groupingRevision: 0,
            canManage: true,
          },
        }),
      )
      .mockResolvedValueOnce(Response.json({ preview: { affectedOccurrences: 3, groups: 1 } }))
      .mockResolvedValueOnce(
        Response.json({
          contentEditorBehavior: {
            automaticallyGroupIdenticalStrings: true,
            groupingRevision: 1,
            canManage: true,
          },
        }),
      )
      .mockResolvedValueOnce(Response.json({ files: [] }))
      .mockResolvedValueOnce(Response.json({ files: [] }))
      .mockResolvedValueOnce(Response.json({ locales: [] }))
      .mockResolvedValueOnce(Response.json({ files: [] }));
    const client = clientWith(fetchMock);

    await client.project.list("acme");
    await client.project.create("acme", {
      name: "Website",
      sourceLocale: "en-US",
      targetLocales: ["fr-FR"],
    });
    await client.project.get("acme", "project/1");
    await client.project.update("acme", "project/1", { name: "Docs" });
    await client.project.delete("acme", "project/1", "Docs");
    await client.project.localeProgress("acme", "project/1");
    await client.project.openJobCount("acme", "project/1");
    await client.project.contentEditorBehavior("acme", "project/1");
    await client.project.previewContentEditorBehavior("acme", "project/1");
    await client.project.updateContentEditorBehavior("acme", "project/1", {
      automaticallyGroupIdenticalStrings: true,
    });
    await client.project.files("acme", "project/1", { limit: 500, search: "home" });
    await client.project.workspaceFiles("acme", { limit: 100 });
    await client.project.localeProgress("acme", "project/1", { branch: "feature/a" });
    await client.project.fileProgress("acme", "project/1", "fr-FR", { branch: " " });

    expect(fetchMock.mock.calls[0][0]).toBe(`${DEFAULT_GO_SVC_BASE_URL}/v1/orgs/acme/projects`);
    expect((fetchMock.mock.calls[1][1] as RequestInit).method).toBe("POST");
    expect(fetchMock.mock.calls[2][0]).toBe(
      `${DEFAULT_GO_SVC_BASE_URL}/v1/orgs/acme/projects/project%2F1`,
    );
    expect((fetchMock.mock.calls[3][1] as RequestInit).method).toBe("PATCH");
    expect((fetchMock.mock.calls[4][1] as RequestInit).method).toBe("DELETE");
    expect((fetchMock.mock.calls[4][1] as RequestInit).body).toBe(
      JSON.stringify({ confirmName: "Docs" }),
    );
    expect(fetchMock.mock.calls[5][0]).toBe(
      `${DEFAULT_GO_SVC_BASE_URL}/v1/orgs/acme/projects/project%2F1/locale-progress`,
    );
    expect(fetchMock.mock.calls[6][0]).toBe(
      `${DEFAULT_GO_SVC_BASE_URL}/v1/orgs/acme/projects/project%2F1/open-job-count`,
    );
    expect(fetchMock.mock.calls[7][0]).toBe(
      `${DEFAULT_GO_SVC_BASE_URL}/v1/orgs/acme/projects/project%2F1/content-editor-behavior`,
    );
    expect(fetchMock.mock.calls[8][0]).toBe(
      `${DEFAULT_GO_SVC_BASE_URL}/v1/orgs/acme/projects/project%2F1/content-editor-behavior/preview`,
    );
    expect((fetchMock.mock.calls[9][1] as RequestInit).method).toBe("PATCH");
    expect(fetchMock.mock.calls[10][0]).toBe(
      `${DEFAULT_GO_SVC_BASE_URL}/v1/orgs/acme/projects/project%2F1/files?limit=500&search=home&readiness=false`,
    );
    expect(fetchMock.mock.calls[11][0]).toBe(
      `${DEFAULT_GO_SVC_BASE_URL}/v1/orgs/acme/workspace-files?limit=100`,
    );
    expect(fetchMock.mock.calls[12][0]).toBe(
      `${DEFAULT_GO_SVC_BASE_URL}/v1/orgs/acme/projects/project%2F1/locale-progress?branch=feature%2Fa`,
    );
    expect(fetchMock.mock.calls[13][0]).toBe(
      `${DEFAULT_GO_SVC_BASE_URL}/v1/orgs/acme/projects/project%2F1/file-progress?locale=fr-FR`,
    );
  });

  it("lists, invites, updates, and removes workspace members", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        Response.json({
          members: [],
          memberManagement: { canInvite: true, assignableRoles: ["member"] },
        }),
      )
      .mockResolvedValueOnce(
        Response.json({
          member: { workosUserId: "user_1", email: "ada@example.com", role: "member" },
        }),
      )
      .mockResolvedValueOnce(
        Response.json({
          member: { workosUserId: "user_1", email: "ada@example.com", role: "developer" },
        }),
      )
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(
        Response.json({
          blockedReason: null,
          apiKeys: [],
          automations: [],
          apiKeyTotal: 0,
          automationTotal: 0,
        }),
      )
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    const client = clientWith(fetchMock);

    await client.member.list("acme");
    await client.member.invite("acme", { email: "ada@example.com", role: "member" });
    await client.member.update("acme", "user_1", { role: "developer" });
    await client.member.remove("acme", "user_1");
    await expect(client.member.leavePreview("acme")).resolves.toEqual({
      blockedReason: null,
      apiKeys: [],
      automations: [],
      apiKeyTotal: 0,
      automationTotal: 0,
    });
    await client.member.leave("acme");

    expect(fetchMock.mock.calls[0][0]).toBe(`${DEFAULT_GO_SVC_BASE_URL}/v1/orgs/acme/members`);
    expect((fetchMock.mock.calls[1][1] as RequestInit).method).toBe("POST");
    expect((fetchMock.mock.calls[1][1] as RequestInit).body).toBe(
      '{"email":"ada@example.com","role":"member"}',
    );
    expect(fetchMock.mock.calls[2][0]).toBe(
      `${DEFAULT_GO_SVC_BASE_URL}/v1/orgs/acme/members/user_1`,
    );
    expect((fetchMock.mock.calls[2][1] as RequestInit).method).toBe("PATCH");
    expect((fetchMock.mock.calls[3][1] as RequestInit).method).toBe("DELETE");
    expect(fetchMock.mock.calls[4][0]).toBe(
      `${DEFAULT_GO_SVC_BASE_URL}/v1/orgs/acme/members/leave`,
    );
    expect(fetchMock.mock.calls[5][0]).toBe(
      `${DEFAULT_GO_SVC_BASE_URL}/v1/orgs/acme/members/leave`,
    );
    expect((fetchMock.mock.calls[5][1] as RequestInit).method).toBe("POST");
  });

  it("reads and updates workspace settings", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        Response.json({
          workspace: {
            id: "org-1",
            workosOrganizationId: "org_1",
            name: "Acme",
            slug: "acme",
            lifecycleStatus: "active",
            archivedAt: null,
            identityProvider: "workos",
          },
        }),
      )
      .mockResolvedValueOnce(
        Response.json({
          workspace: {
            id: "org-1",
            workosOrganizationId: "org_1",
            name: "Acme Localization",
            slug: "acme-localization",
            lifecycleStatus: "active",
            archivedAt: null,
            identityProvider: "workos",
          },
          redirectTo: "/org/acme-localization/settings/account",
        }),
      );
    const client = clientWith(fetchMock);

    await client.workspace.get("acme");
    const updated = await client.workspace.update("acme", {
      name: "Acme Localization",
      slug: "acme-localization",
    });

    expect(updated.redirectTo).toBe("/org/acme-localization/settings/account");
    expect(fetchMock.mock.calls[0][0]).toBe(`${DEFAULT_GO_SVC_BASE_URL}/v1/orgs/acme/workspace`);
    expect(fetchMock.mock.calls[1][0]).toBe(`${DEFAULT_GO_SVC_BASE_URL}/v1/orgs/acme/workspace`);
    expect((fetchMock.mock.calls[1][1] as RequestInit).method).toBe("PATCH");
    expect((fetchMock.mock.calls[1][1] as RequestInit).body).toBe(
      '{"name":"Acme Localization","slug":"acme-localization"}',
    );
  });

  it("reads workspace resource usage", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      Response.json({
        resourceUsage: { seats: 2, projects: 1, automations: 0, integrations: 3 },
      }),
    );
    const client = clientWith(fetchMock);

    await expect(client.billing.resourceUsage("acme")).resolves.toEqual({
      resourceUsage: { seats: 2, projects: 1, automations: 0, integrations: 3 },
    });
    expect(fetchMock.mock.calls[0][0]).toBe(
      `${DEFAULT_GO_SVC_BASE_URL}/v1/orgs/acme/billing/resource-usage`,
    );
  });

  it("accepts successful empty responses", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
    const client = clientWith(fetchMock);

    await expect(client.team.delete("acme", "team-1")).resolves.toBeUndefined();
  });

  it("lists, creates, and revokes personal access tokens", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ apiKeys: [] }))
      .mockResolvedValueOnce(
        Response.json({
          apiKey: {
            id: "key-1",
            name: "CI",
            keyPrefix: "hl_AbCd",
            permissions: ["jobs:read"],
            createdAt: "2026-10-05T00:00:00.000Z",
            key: "hl_secret",
            owner: null,
          },
        }),
      )
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    const client = clientWith(fetchMock);

    await client.apiKey.list("acme");
    await client.apiKey.create("acme", { name: "CI" });
    await client.apiKey.revoke("acme", "7f1c9d1e-4b2a-4c3d-8e5f-0a1b2c3d4e5f");

    expect(fetchMock.mock.calls[0][0]).toBe(`${DEFAULT_GO_SVC_BASE_URL}/v1/orgs/acme/api-keys`);
    expect((fetchMock.mock.calls[1][1] as RequestInit).method).toBe("POST");
    expect((fetchMock.mock.calls[1][1] as RequestInit).body).toBe('{"name":"CI"}');
    expect(fetchMock.mock.calls[2][0]).toBe(
      `${DEFAULT_GO_SVC_BASE_URL}/v1/orgs/acme/api-keys/7f1c9d1e-4b2a-4c3d-8e5f-0a1b2c3d4e5f`,
    );
    expect((fetchMock.mock.calls[2][1] as RequestInit).method).toBe("DELETE");
  });

  it("throws typed HTTP errors when the JSON error body is not an object", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response("null", {
        status: 502,
        headers: { "Content-Type": "application/json" },
      }),
    );
    const client = clientWith(fetchMock);

    const error = await client.team.list("acme").catch((cause: unknown) => cause);

    expect(error).toBeInstanceOf(GoSvcClientError);
    expect(error).toMatchObject({
      code: "http_error",
      message: "go-svc request failed with status 502",
      status: 502,
    });
  });

  it("throws typed errors from go-svc error envelopes", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      Response.json(
        {
          error: "organization_access_denied",
          message: "Organization access denied",
          details: { organizationSlug: "acme" },
        },
        { status: 403 },
      ),
    );
    const client = clientWith(fetchMock);

    const error = await client.team.list("acme").catch((cause: unknown) => cause);

    expect(error).toBeInstanceOf(GoSvcClientError);
    expect(error).toMatchObject({
      code: "organization_access_denied",
      message: "Organization access denied",
      status: 403,
      details: { organizationSlug: "acme" },
    });
  });

  it("reports invalid successful JSON responses", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response("<html>upstream failure</html>", {
        status: 200,
        headers: { "Content-Type": "text/html" },
      }),
    );
    const client = clientWith(fetchMock);

    await expect(client.team.list("acme")).rejects.toMatchObject({
      code: "invalid_response",
      status: 200,
    });
  });

  it("reports missing tokens before issuing a request", async () => {
    const fetchMock = vi.fn();
    const client = clientWith(fetchMock, () => " ");

    await expect(client.team.list("acme")).rejects.toMatchObject({
      code: "missing_access_token",
      status: null,
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("wraps network failures", async () => {
    const fetchMock = vi.fn().mockRejectedValue(new TypeError("fetch failed"));
    const client = clientWith(fetchMock);

    await expect(client.team.list("acme")).rejects.toMatchObject({
      code: "network_error",
      status: null,
    });
  });

  it("returns download metadata and forwards abort signals", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response("Brand\n", {
        headers: {
          "Content-Disposition": `attachment; filename*=UTF-8''dictionary%20en.txt`,
          "Content-Type": "text/plain; charset=utf-8",
          "X-Hyperlocalise-Export-Warning-Count": "3",
        },
      }),
    );
    const client = clientWith(fetchMock);
    const controller = new AbortController();

    const result = await client.dictionary.words.export("acme", "dictionary/1", "en-US", {
      signal: controller.signal,
    });

    expect(result.filename).toBe("dictionary en.txt");
    expect(result.contentType).toBe("text/plain; charset=utf-8");
    expect(result.warningCount).toBe(3);
    expect(await result.blob.text()).toBe("Brand\n");
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(
      `${DEFAULT_GO_SVC_BASE_URL}/v1/orgs/acme/dictionaries/dictionary%2F1/words/export?locale=en-US`,
    );
    expect(init.signal).toBe(controller.signal);
  });

  it("defaults export warning count when the header is absent", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response("id,term\n", {
        headers: {
          "Content-Disposition": `attachment; filename="glossary.csv"`,
          "Content-Type": "text/csv",
        },
      }),
    );
    const client = clientWith(fetchMock);

    const result = await client.glossary.export("acme", "glossary/1", { format: "csv" });

    expect(result.warningCount).toBe(0);
    expect(result.filename).toBe("glossary.csv");
  });

  it("routes CAT reads through the nested files/detail/cat path", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ targets: [] }))
      .mockResolvedValueOnce(Response.json({ contentEditorQueue: { segments: [] } }));
    const client = clientWith(fetchMock);

    await client.cat.targets("acme / eu", "project/1", {
      segments: [{ externalStringId: "key/1", sourcePath: "a.json" }],
      targetLocales: ["fr"],
    });
    await client.cat.queue("acme / eu", "project/1", {
      sourcePath: "a.json",
      targetLocale: "fr",
    });

    expect(fetchMock.mock.calls[0][0]).toBe(
      `${DEFAULT_GO_SVC_BASE_URL}/v1/orgs/acme%20%2F%20eu/projects/project%2F1/files/detail/cat/targets`,
    );
    expect((fetchMock.mock.calls[0][1] as RequestInit).method).toBe("POST");
    expect(fetchMock.mock.calls[0][1]).toMatchObject({
      body: JSON.stringify({
        segments: [{ externalStringId: "key/1", sourcePath: "a.json" }],
        targetLocales: ["fr"],
      }),
    });
    expect(fetchMock.mock.calls[1][0]).toBe(
      `${DEFAULT_GO_SVC_BASE_URL}/v1/orgs/acme%20%2F%20eu/projects/project%2F1/files/detail/cat/queue?sourcePath=a.json&targetLocale=fr`,
    );
  });

  it("looks up the next untranslated string next to the queue it belongs to", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(Response.json({ nextUntranslated: null }));

    await expect(
      clientWith(fetchMock).cat.nextUntranslated("acme", "project_1", {
        sourcePath: "a.json",
        targetLocale: "fr",
        offset: 50,
      }),
    ).resolves.toEqual({ nextUntranslated: null });

    expect(fetchMock.mock.calls[0][0]).toBe(
      `${DEFAULT_GO_SVC_BASE_URL}/v1/orgs/acme/projects/project_1/files/detail/cat/queue/next-untranslated?sourcePath=a.json&targetLocale=fr&offset=50`,
    );
  });

  it("splits and joins segments, and reads what a refused edit would discard", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        Response.json({
          segments: [
            { externalStringId: "k1", key: "p#2#srx.0", sourceText: "One. " },
            { externalStringId: "k2", key: "p#2#srx.1", sourceText: "Two." },
          ],
          removedExternalStringIds: ["k0"],
        }),
      )
      .mockResolvedValueOnce(
        Response.json({
          segments: [{ externalStringId: "k1", key: "p#1#join.p#2", sourceText: "One.¶Two." }],
          removedExternalStringIds: ["k2"],
        }),
      );
    const client = clientWith(fetchMock);

    const split = await client.cat.splitSegment("acme", "project-1", "k0", {
      sourcePath: "brochure.docx",
      externalStringId: "k0",
      offset: 5,
    });
    expect(split.segments.map((segment) => segment.key)).toEqual(["p#2#srx.0", "p#2#srx.1"]);
    expect(fetchMock.mock.calls[0][0]).toBe(
      `${DEFAULT_GO_SVC_BASE_URL}/v1/orgs/acme/projects/project-1/files/detail/cat/segments/k0/split`,
    );

    const joined = await client.cat.joinSegmentWithNext("acme", "project-1", "k1", {
      sourcePath: "brochure.docx",
      externalStringId: "k1",
    });
    expect(fetchMock.mock.calls[1][0]).toBe(
      `${DEFAULT_GO_SVC_BASE_URL}/v1/orgs/acme/projects/project-1/files/detail/cat/segments/k1/join-next`,
    );
    expect(joined.removedExternalStringIds).toEqual(["k2"]);
  });

  it("downloads glossary import backups under the import-reports path", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response("backup", {
        headers: {
          "Content-Disposition": `attachment; filename="backup.xlsx"`,
          "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        },
      }),
    );
    const client = clientWith(fetchMock);

    const result = await client.glossary.importBackup("acme", "glossary/1", "report/9");

    expect(fetchMock.mock.calls[0][0]).toBe(
      `${DEFAULT_GO_SVC_BASE_URL}/v1/orgs/acme/glossaries/glossary%2F1/import-reports/report%2F9/backup`,
    );
    expect(result.filename).toBe("backup.xlsx");
    expect(result.warningCount).toBe(0);
  });

  it("supports repeated query parameters", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(Response.json({ activityLogs: [], actors: [], nextCursor: null }));
    const client = clientWith(fetchMock);

    await client.activityLog.list("acme", {
      eventTypes: ["project_created", "project_deleted"],
      range: "30d",
    });

    expect(fetchMock.mock.calls[0][0]).toBe(
      `${DEFAULT_GO_SVC_BASE_URL}/v1/orgs/acme/activity-logs?eventTypes=project_created&eventTypes=project_deleted&range=30d&newEventTypes=true`,
    );
  });

  it("sends a glossary import's exact size with its upload request", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(Response.json({ reportId: "report-1" }, { status: 201 }));
    const body = {
      format: "csv" as const,
      sourceFilename: "terms.csv",
      contentType: "text/csv",
      byteSize: 12,
    };
    await clientWith(fetchMock).glossary.importUpload("acme", "glossary-1", body);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(
      `${DEFAULT_GO_SVC_BASE_URL}/v1/orgs/acme/glossaries/glossary-1/concepts/import/uploads`,
    );
    expect(JSON.parse(init.body as string)).toEqual(body);
  });

  it("nests resource methods such as glossary.create", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      Response.json({
        glossary: {
          id: "glossary-1",
          name: "Brand",
        },
      }),
    );
    const client = clientWith(fetchMock);

    await client.glossary.create("acme", {
      name: "Brand",
      sourceLocale: "en",
    });

    expect(fetchMock.mock.calls[0][0]).toBe(`${DEFAULT_GO_SVC_BASE_URL}/v1/orgs/acme/glossaries`);
    expect((fetchMock.mock.calls[0][1] as RequestInit).method).toBe("POST");
  });

  it("lists translation memories from go-svc with source and project filters", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      Response.json({
        memories: [],
        total: 0,
      }),
    );
    const client = clientWith(fetchMock);

    await client.memory.list("acme", {
      limit: 25,
      offset: 50,
      source: "native",
      projectId: "project-1",
    });

    expect(fetchMock.mock.calls[0][0]).toBe(
      `${DEFAULT_GO_SVC_BASE_URL}/v1/orgs/acme/translation-memories?limit=25&offset=50&source=native&projectId=project-1`,
    );
  });

  it("lists, reads, and updates translation memory entries from go-svc", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        Response.json({
          memoryEntries: [],
          nextCursor: null,
          total: 0,
          pagination: { limit: 50, returned: 0, hasMore: false },
        }),
      )
      .mockResolvedValueOnce(
        Response.json({
          memoryEntry: { id: "entry-1" },
          capabilities: { canEdit: true, readOnlyReason: null },
        }),
      )
      .mockResolvedValueOnce(
        Response.json({
          memoryEntry: { id: "entry-1", targetText: "Salut" },
          capabilities: { canEdit: true, readOnlyReason: null },
        }),
      );
    const client = clientWith(fetchMock);

    await client.memory.entries.list("acme", "memory-1", {
      limit: 50,
      search: "invoice",
      sourceLocale: "en-US",
      reviewStatus: "pending",
    });
    await client.memory.entries.get("acme", "memory-1", "entry-1");
    await client.memory.entries.update("acme", "memory-1", "entry-1", {
      expectedVersion: 1,
      targetText: "Salut",
    });

    expect(fetchMock.mock.calls[0][0]).toBe(
      `${DEFAULT_GO_SVC_BASE_URL}/v1/orgs/acme/translation-memories/memory-1/entries?limit=50&search=invoice&sourceLocale=en-US&reviewStatus=pending`,
    );
    expect(fetchMock.mock.calls[1][0]).toBe(
      `${DEFAULT_GO_SVC_BASE_URL}/v1/orgs/acme/translation-memories/memory-1/entries/entry-1`,
    );
    expect((fetchMock.mock.calls[2][1] as RequestInit).method).toBe("PATCH");
  });

  it("lists translation memory interchange attempts from go-svc", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      Response.json({
        memoryImportAttempts: [],
        nextCursor: null,
        total: 0,
        pagination: { limit: 20, returned: 0, hasMore: false },
      }),
    );
    const client = clientWith(fetchMock);

    await client.memory.importAttempts.list("acme", "memory-1", {
      limit: 20,
      cursor: "cursor-1",
    });

    expect(fetchMock.mock.calls[0][0]).toBe(
      `${DEFAULT_GO_SVC_BASE_URL}/v1/orgs/acme/translation-memories/memory-1/import-attempts?limit=20&cursor=cursor-1`,
    );
  });

  it("queues memory exports and resolves their signed download URL", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        Response.json(
          { attemptId: "attempt-1", operation: "export", status: "queued" },
          {
            status: 202,
          },
        ),
      )
      .mockResolvedValueOnce(
        Response.json({
          url: "https://storage.example/export.tmx",
          method: "GET",
          expiresAt: "2026-10-05T10:00:00.000Z",
          filename: "memory.tmx",
        }),
      );
    const client = clientWith(fetchMock);

    await expect(
      client.memory.entries.createExport("acme", "memory-1", {
        format: "tmx",
        sourceLocale: "en-US",
        targetLocale: "fr-FR",
      }),
    ).resolves.toMatchObject({ attemptId: "attempt-1", status: "queued" });
    await expect(
      client.memory.importAttempts.downloadUrl("acme", "memory-1", "attempt-1"),
    ).resolves.toMatchObject({ filename: "memory.tmx" });

    expect(fetchMock.mock.calls[0][0]).toBe(
      `${DEFAULT_GO_SVC_BASE_URL}/v1/orgs/acme/translation-memories/memory-1/entries/export?format=tmx&sourceLocale=en-US&targetLocale=fr-FR`,
    );
    expect((fetchMock.mock.calls[0][1] as RequestInit).method).toBe("POST");
    expect(fetchMock.mock.calls[1][0]).toBe(
      `${DEFAULT_GO_SVC_BASE_URL}/v1/orgs/acme/translation-memories/memory-1/import-attempts/attempt-1/download`,
    );
  });

  it("creates memory import uploads and queues apply", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        Response.json(
          {
            attemptId: "attempt-1",
            operation: "import",
            status: "upload_pending",
            upload: {
              url: "https://storage.example/upload.tmx",
              method: "PUT",
              headers: { "Content-Type": ["application/xml"] },
              expiresAt: "2026-10-06T10:00:00.000Z",
            },
          },
          { status: 201 },
        ),
      )
      .mockResolvedValueOnce(Response.json({ attemptId: "attempt-1", status: "queued" }));
    const client = clientWith(fetchMock);

    await expect(
      client.memory.entries.createImportUpload("acme", "memory-1", {
        format: "tmx",
        sourceFilename: "memory.tmx",
        contentType: "application/xml",
        byteSize: 6,
      }),
    ).resolves.toMatchObject({ attemptId: "attempt-1", status: "upload_pending" });
    await expect(
      client.memory.entries.queueImport("acme", "memory-1", {
        attemptId: "attempt-1",
        mode: "apply",
      }),
    ).resolves.toMatchObject({ attemptId: "attempt-1", status: "queued" });

    expect(fetchMock.mock.calls[0][0]).toBe(
      `${DEFAULT_GO_SVC_BASE_URL}/v1/orgs/acme/translation-memories/memory-1/entries/import/uploads`,
    );
    expect((fetchMock.mock.calls[0][1] as RequestInit).method).toBe("POST");
    expect(JSON.parse((fetchMock.mock.calls[0][1] as RequestInit).body as string)).toMatchObject({
      byteSize: 6,
    });
    expect(fetchMock.mock.calls[1][0]).toBe(
      `${DEFAULT_GO_SVC_BASE_URL}/v1/orgs/acme/translation-memories/memory-1/entries/import`,
    );
    expect((fetchMock.mock.calls[1][1] as RequestInit).method).toBe("POST");
  });

  it("sends memory import options and the export review status", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ attemptId: "attempt-1", status: "queued" }))
      .mockResolvedValueOnce(Response.json({ attemptId: "export-1", status: "queued" }));
    const client = clientWith(fetchMock);

    await client.memory.entries.queueImport("acme", "memory-1", {
      attemptId: "attempt-1",
      mode: "preview",
      reviewStatus: "approved",
      conflictMode: "overwrite",
    });
    expect(JSON.parse((fetchMock.mock.calls[0][1] as RequestInit).body as string)).toEqual({
      attemptId: "attempt-1",
      mode: "preview",
      reviewStatus: "approved",
      conflictMode: "overwrite",
    });

    await client.memory.entries.createExport("acme", "memory-1", {
      format: "tmx",
      reviewStatus: "all",
    });
    const exportUrl = new URL(fetchMock.mock.calls[1][0] as string);
    expect(exportUrl.pathname).toBe("/v1/orgs/acme/translation-memories/memory-1/entries/export");
    expect(exportUrl.searchParams.get("reviewStatus")).toBe("all");
    expect((fetchMock.mock.calls[1][1] as RequestInit).method).toBe("POST");
  });

  it("cancels a stale memory import upload session", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ attemptId: "attempt-1", status: "failed" }));
    const client = clientWith(fetchMock);

    await expect(
      client.memory.entries.cancelImport("acme", "memory-1", { attemptId: "attempt-1" }),
    ).resolves.toMatchObject({ attemptId: "attempt-1", status: "failed" });

    expect(fetchMock.mock.calls[0][0]).toBe(
      `${DEFAULT_GO_SVC_BASE_URL}/v1/orgs/acme/translation-memories/memory-1/entries/import`,
    );
    expect((fetchMock.mock.calls[0][1] as RequestInit).method).toBe("POST");
    expect(JSON.parse((fetchMock.mock.calls[0][1] as RequestInit).body as string)).toMatchObject({
      attemptId: "attempt-1",
      mode: "cancel",
    });
  });

  it("rejects invalid base URLs and non-absolute paths", async () => {
    expect(
      () =>
        new GoSvcClient({
          getAccessToken: () => "access-token",
          baseUrl: "ftp://api.example.com",
        }),
    ).toThrow(TypeError);

    const fetchMock = vi.fn();
    const request = new GoSvcRequest({
      getAccessToken: () => "access-token",
      fetch: fetchMock as unknown as typeof fetch,
    });

    await expect(request.json("v1/orgs/acme/teams")).rejects.toThrow(TypeError);
    await expect(request.json("//evil.example/v1/orgs/acme/teams")).rejects.toThrow(TypeError);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("rethrows abort errors without wrapping them as network failures", async () => {
    const abortError = new DOMException("Aborted", "AbortError");
    const fetchMock = vi.fn().mockRejectedValue(abortError);
    const request = new GoSvcRequest({
      getAccessToken: () => "access-token",
      fetch: fetchMock as unknown as typeof fetch,
    });

    await expect(request.json("/v1/orgs/acme/teams")).rejects.toBe(abortError);
  });

  it("loads overview project extras for selected live ids", async () => {
    const fetchMock = vi.fn().mockResolvedValue(Response.json({ projects: [] }));
    const client = clientWith(fetchMock);

    await client.overview.projects("acme / eu", {
      query: { id: ["ext:crowdin:oldest", "ext:crowdin:older"] },
    });

    expect(fetchMock).toHaveBeenCalledOnce();
    const [url] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(
      `${DEFAULT_GO_SVC_BASE_URL}/v1/orgs/acme%20%2F%20eu/overview/projects?id=ext%3Acrowdin%3Aoldest&id=ext%3Acrowdin%3Aolder`,
    );
  });

  it("loads overview sections from dedicated go-svc routes", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      Response.json({
        metrics: {
          jobs: { count: 0, series: [0, 0, 0, 0, 0, 0, 0] },
          translations: { count: 0, series: [0, 0, 0, 0, 0, 0, 0] },
          automations: null,
          issues: { open: 0, p1: 0 },
        },
      }),
    );
    const client = clientWith(fetchMock);

    await client.overview.metrics("acme / eu");

    expect(fetchMock).toHaveBeenCalledOnce();
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(`${DEFAULT_GO_SVC_BASE_URL}/v1/orgs/acme%20%2F%20eu/overview/metrics`);
    expect(init.method).toBe("GET");
  });

  it("asks for what is left in the given overview tasks", async () => {
    const fetchMock = vi.fn().mockResolvedValue(Response.json({ workload: [] }));
    const client = clientWith(fetchMock);

    await client.overview.workload("acme", ["job_1", "job_2"]);

    const [url] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(
      `${DEFAULT_GO_SVC_BASE_URL}/v1/orgs/acme/overview/workload?job=job_1&job=job_2`,
    );
  });

  it("asks for the numbers of the given jobs", async () => {
    const fetchMock = vi.fn().mockResolvedValue(Response.json({ numbers: [] }));
    const client = clientWith(fetchMock);

    await client.job.numbers("acme", ["job_1", "job_2"]);

    const [url] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(`${DEFAULT_GO_SVC_BASE_URL}/v1/orgs/acme/jobs/numbers?job=job_1&job=job_2`);
  });

  it("deletes issue-sheet resources with encoded path segments", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
    const client = clientWith(fetchMock);

    await client.issueSheet.delete("acme / eu", "project/1", "WEB-1");

    expect(fetchMock).toHaveBeenCalledOnce();
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(
      `${DEFAULT_GO_SVC_BASE_URL}/v1/orgs/acme%20%2F%20eu/projects/project%2F1/issue-sheet/WEB-1`,
    );
    expect(init.method).toBe("DELETE");
  });

  it("lists organization issues and runs bulk actions on org routes", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ issues: [], total: 0, summary: { total: 0 } }))
      .mockResolvedValueOnce(
        Response.json({
          bulkAction: {
            action: "unassign",
            requested: 1,
            succeeded: 1,
            failed: 0,
            unchanged: 0,
            results: [],
          },
        }),
      )
      .mockResolvedValueOnce(Response.json({ issues: [] }))
      .mockResolvedValueOnce(Response.json({ issue: { id: "issue_1" } }));
    const client = clientWith(fetchMock);

    await client.issueSheet.listOrg("acme / eu", { status: "open", projectId: "project/1" });
    await client.issueSheet.bulkActions("acme / eu", {
      action: "unassign",
      issues: [{ issueId: "11111111-1111-4111-8111-111111111111", projectId: "project/1" }],
    });
    await client.issueSheet.searchOrg("acme / eu", { q: "copy", limit: 20 });
    await client.issueSheet.getOrg("acme / eu", "WEB-1");

    expect(fetchMock.mock.calls.map(([url, init]) => [url, (init as RequestInit).method])).toEqual([
      [
        `${DEFAULT_GO_SVC_BASE_URL}/v1/orgs/acme%20%2F%20eu/issues?status=open&projectId=project%2F1`,
        "GET",
      ],
      [`${DEFAULT_GO_SVC_BASE_URL}/v1/orgs/acme%20%2F%20eu/issues/bulk-actions`, "POST"],
      [
        `${DEFAULT_GO_SVC_BASE_URL}/v1/orgs/acme%20%2F%20eu/issue-sheet/search?q=copy&limit=20`,
        "GET",
      ],
      [`${DEFAULT_GO_SVC_BASE_URL}/v1/orgs/acme%20%2F%20eu/issue-sheet/WEB-1`, "GET"],
    ]);
  });

  it("lists conversations, messages, and linked jobs from native go-svc reads", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ conversations: [] }))
      .mockResolvedValueOnce(Response.json({ conversation: { id: "conv-1" }, messages: [] }))
      .mockResolvedValueOnce(Response.json({ messages: [] }))
      .mockResolvedValueOnce(Response.json({ jobs: [] }));
    const client = clientWith(fetchMock);

    await client.conversation.list("acme / eu", {
      limit: 50,
      projectId: "project/1",
      status: "active",
    });
    await client.conversation.get("acme / eu", "conv/1");
    await client.conversation.listMessages("acme / eu", "conv/1");
    await client.conversation.listJobs("acme / eu", "conv/1");

    expect(fetchMock.mock.calls.map(([url, init]) => [url, (init as RequestInit).method])).toEqual([
      [
        `${DEFAULT_GO_SVC_BASE_URL}/v1/orgs/acme%20%2F%20eu/conversations?limit=50&projectId=project%2F1&status=active`,
        "GET",
      ],
      [`${DEFAULT_GO_SVC_BASE_URL}/v1/orgs/acme%20%2F%20eu/conversations/conv%2F1`, "GET"],
      [`${DEFAULT_GO_SVC_BASE_URL}/v1/orgs/acme%20%2F%20eu/conversations/conv%2F1/messages`, "GET"],
      [`${DEFAULT_GO_SVC_BASE_URL}/v1/orgs/acme%20%2F%20eu/conversations/conv%2F1/jobs`, "GET"],
    ]);
  });

  it("encodes organization and issue-sheet path segments", () => {
    expect(orgPath("acme / eu", "dictionaries", "dict/1")).toBe(
      "/v1/orgs/acme%20%2F%20eu/dictionaries/dict%2F1",
    );
    expect(issueSheetPath("acme", "project/1", "issues", "ISS-1")).toBe(
      "/v1/orgs/acme/projects/project%2F1/issue-sheet/issues/ISS-1",
    );
    expect(catPath("acme / eu", "project/1", "segments", "key/1", "target")).toBe(
      "/v1/orgs/acme%20%2F%20eu/projects/project%2F1/files/detail/cat/segments/key%2F1/target",
    );
  });

  it("lists jobs and project job status from native go-svc reads", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ jobs: [] }))
      .mockResolvedValueOnce(Response.json({ jobs: [] }))
      .mockResolvedValueOnce(Response.json({ job: { id: "job-1" } }))
      .mockResolvedValueOnce(Response.json({ job: { id: "job-1" } }))
      .mockResolvedValueOnce(Response.json({ job: { id: "job-1", status: "running" } }));
    const client = clientWith(fetchMock);

    await client.job.list("acme / eu", { status: "running", open: true, limit: 20 });
    await client.job.listProject("acme / eu", "project/1", { kind: "translation" });
    await client.job.get("acme / eu", "job/1");
    await client.job.getProject("acme / eu", "project/1", "job/1");
    await client.job.status("acme / eu", "project/1", "job/1");

    expect(fetchMock.mock.calls.map(([url, init]) => [url, (init as RequestInit).method])).toEqual([
      [
        `${DEFAULT_GO_SVC_BASE_URL}/v1/orgs/acme%20%2F%20eu/jobs?status=running&open=true&limit=20`,
        "GET",
      ],
      [
        `${DEFAULT_GO_SVC_BASE_URL}/v1/orgs/acme%20%2F%20eu/projects/project%2F1/jobs?kind=translation`,
        "GET",
      ],
      [`${DEFAULT_GO_SVC_BASE_URL}/v1/orgs/acme%20%2F%20eu/jobs/job%2F1`, "GET"],
      [
        `${DEFAULT_GO_SVC_BASE_URL}/v1/orgs/acme%20%2F%20eu/projects/project%2F1/jobs/job%2F1`,
        "GET",
      ],
      [
        `${DEFAULT_GO_SVC_BASE_URL}/v1/orgs/acme%20%2F%20eu/projects/project%2F1/jobs/job%2F1/status`,
        "GET",
      ],
    ]);
  });

  it("reads and mutates Crowdin TMS jobs through go-svc", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ jobs: [] }))
      .mockResolvedValueOnce(Response.json({ jobs: [] }))
      .mockResolvedValueOnce(Response.json({ jobs: [{ id: "ext:crowdin:7:11" }] }))
      .mockResolvedValueOnce(Response.json({ job: { id: "ext:crowdin:7:10" } }))
      .mockResolvedValueOnce(Response.json({ job: { id: "ext:crowdin:7:10" } }))
      .mockResolvedValueOnce(Response.json({ job: { id: "ext:crowdin:7:10" } }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(Response.json({ files: [] }))
      .mockResolvedValueOnce(Response.json({ comments: [] }))
      .mockResolvedValueOnce(Response.json({ members: [] }))
      .mockResolvedValueOnce(Response.json({ projects: [] }))
      .mockResolvedValueOnce(Response.json({ localeReadiness: {} }));
    const client = clientWith(fetchMock);

    await client.tms.listJobs("acme", { mine: true, recent: false });
    await client.tms.listProjectJobs("acme", "ext:crowdin:7", { mine: false });
    await client.tms.createProjectJobs("acme", "ext:crowdin:7", {
      title: "Homepage",
      targetLocales: ["fr"],
      fileIds: ["1"],
    });
    await client.tms.getJob("acme", "ext:crowdin:7:10");
    await client.tms.updateJob("acme", "ext:crowdin:7:10", { title: "Renamed" });
    await client.tms.updateJobDescription("acme", "ext:crowdin:7:10", "Notes");
    await client.tms.deleteJob("acme", "ext:crowdin:7:10");
    await client.tms.listJobFiles("acme", "ext:crowdin:7:10");
    await client.tms.listJobComments("acme", "ext:crowdin:7:10");
    await client.tms.listProjectMembers("acme", "ext:crowdin:7");
    await client.tms.listProjects("acme");
    await client.tms.getLocaleReadiness("acme", "ext:crowdin:7", "fr");

    expect(fetchMock.mock.calls.map(([url, init]) => [url, (init as RequestInit).method])).toEqual([
      [`${DEFAULT_GO_SVC_BASE_URL}/v1/orgs/acme/tms/jobs?mine=true&recent=false`, "GET"],
      [`${DEFAULT_GO_SVC_BASE_URL}/v1/orgs/acme/projects/ext%3Acrowdin%3A7/jobs?mine=false`, "GET"],
      [`${DEFAULT_GO_SVC_BASE_URL}/v1/orgs/acme/projects/ext%3Acrowdin%3A7/jobs`, "POST"],
      [`${DEFAULT_GO_SVC_BASE_URL}/v1/orgs/acme/jobs/ext%3Acrowdin%3A7%3A10`, "GET"],
      [`${DEFAULT_GO_SVC_BASE_URL}/v1/orgs/acme/jobs/ext%3Acrowdin%3A7%3A10`, "PATCH"],
      [`${DEFAULT_GO_SVC_BASE_URL}/v1/orgs/acme/jobs/ext%3Acrowdin%3A7%3A10/description`, "PATCH"],
      [`${DEFAULT_GO_SVC_BASE_URL}/v1/orgs/acme/jobs/ext%3Acrowdin%3A7%3A10`, "DELETE"],
      [`${DEFAULT_GO_SVC_BASE_URL}/v1/orgs/acme/jobs/ext%3Acrowdin%3A7%3A10/files`, "GET"],
      [`${DEFAULT_GO_SVC_BASE_URL}/v1/orgs/acme/jobs/ext%3Acrowdin%3A7%3A10/comments`, "GET"],
      [`${DEFAULT_GO_SVC_BASE_URL}/v1/orgs/acme/projects/ext%3Acrowdin%3A7/members`, "GET"],
      [`${DEFAULT_GO_SVC_BASE_URL}/v1/orgs/acme/tms/projects`, "GET"],
      [
        `${DEFAULT_GO_SVC_BASE_URL}/v1/orgs/acme/projects/ext%3Acrowdin%3A7/locale-readiness?languageId=fr`,
        "GET",
      ],
    ]);
  });

  it("lists the connected TMS's glossaries and translation memories through go-svc", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        Response.json({ glossaries: [], pagination: { offset: 25, limit: 25, hasMore: false } }),
      )
      .mockResolvedValueOnce(Response.json({ translationMemories: [] }));
    const client = clientWith(fetchMock);

    await client.tms.listGlossaries("acme", {
      limit: 25,
      offset: 25,
      orderBy: "name asc",
      filter: undefined,
    });
    await client.tms.listTranslationMemories("acme", "p.1");

    expect(fetchMock.mock.calls.map(([url]) => String(url).replaceAll("%20", "+"))).toEqual([
      `${DEFAULT_GO_SVC_BASE_URL}/v1/orgs/acme/tms/live-glossaries?limit=25&offset=25&orderBy=name+asc`,
      `${DEFAULT_GO_SVC_BASE_URL}/v1/orgs/acme/tms/live-translation-memories?externalProjectId=p.1`,
    ]);
  });

  it("surfaces a partial Crowdin job create as an error, not a 2xx success", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      Response.json(
        {
          error: "provider_task_create_partial",
          message: "Created 1 of 2 jobs, then failed: provider unavailable",
          createdCount: 1,
          jobs: [{ id: "ext:crowdin:7:11" }],
        },
        { status: 207 },
      ),
    );
    const client = clientWith(fetchMock);

    await expect(
      client.tms.createProjectJobs("acme", "ext:crowdin:7", {
        title: "Homepage",
        targetLocales: ["fr", "de"],
        fileIds: ["1"],
      }),
    ).rejects.toMatchObject({
      name: "GoSvcClientError",
      code: "provider_task_create_partial",
      status: 207,
      details: { createdCount: 1, jobs: [{ id: "ext:crowdin:7:11" }] },
    });
  });

  it("reads inbox notifications, preferences, and mentions from native go-svc reads", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ notifications: [], total: 0 }))
      .mockResolvedValueOnce(Response.json({ unreadCount: 2 }))
      .mockResolvedValueOnce(Response.json({ notification: { id: "n-1" } }))
      .mockResolvedValueOnce(Response.json({ notification: { id: "n-1" } }))
      .mockResolvedValueOnce(Response.json({ markedCount: 2 }))
      .mockResolvedValueOnce(Response.json({ preferences: { email: true } }))
      .mockResolvedValueOnce(Response.json({ preferences: { email: false } }))
      .mockResolvedValueOnce(Response.json({ mentionSuggestions: { users: [], issues: [] } }))
      .mockResolvedValueOnce(Response.json({ id: "user-1", preferences: null }))
      .mockResolvedValueOnce(Response.json({ id: "user-1", preferences: { theme: "dark" } }))
      .mockResolvedValueOnce(Response.json({ id: "user-1", firstName: "Ada" }));
    const client = clientWith(fetchMock);

    await client.inbox.listNotifications("acme / eu", { unreadOnly: true, limit: 10, offset: 5 });
    await client.inbox.unreadCount("acme / eu");
    await client.inbox.getNotification("acme / eu", "note/1");
    await client.inbox.markNotificationRead("acme / eu", "note/1");
    await client.inbox.markAllNotificationsRead("acme / eu");
    await client.inbox.getPreferences("acme / eu");
    await client.inbox.updatePreferences("acme / eu", {
      emailEnabled: false,
      emailFormat: "digest",
    });
    await client.inbox.mentions("acme / eu", { q: "ada", projectId: "project/1", limit: 8 });
    await client.account.get();
    await client.account.updatePreferences({
      theme: "dark",
      locale: "fr-FR",
      timezone: "Europe/Paris",
      hourCycle: "h23",
      weekStart: "monday",
      editorDensity: "compact",
      editorOneLine: false,
      editorTextSize: 125,
      editorTipsSeen: [],
    });
    await client.account.updateProfile({ firstName: "Ada", lastName: "Lee" });

    expect(fetchMock.mock.calls.map(([url, init]) => [url, (init as RequestInit).method])).toEqual([
      [
        `${DEFAULT_GO_SVC_BASE_URL}/v1/orgs/acme%20%2F%20eu/notifications?unreadOnly=true&limit=10&offset=5`,
        "GET",
      ],
      [`${DEFAULT_GO_SVC_BASE_URL}/v1/orgs/acme%20%2F%20eu/notifications/unread-count`, "GET"],
      [`${DEFAULT_GO_SVC_BASE_URL}/v1/orgs/acme%20%2F%20eu/notifications/note%2F1`, "GET"],
      [`${DEFAULT_GO_SVC_BASE_URL}/v1/orgs/acme%20%2F%20eu/notifications/note%2F1/read`, "POST"],
      [`${DEFAULT_GO_SVC_BASE_URL}/v1/orgs/acme%20%2F%20eu/notifications/read-all`, "POST"],
      [`${DEFAULT_GO_SVC_BASE_URL}/v1/orgs/acme%20%2F%20eu/notification-preferences`, "GET"],
      [`${DEFAULT_GO_SVC_BASE_URL}/v1/orgs/acme%20%2F%20eu/notification-preferences`, "PUT"],
      [
        `${DEFAULT_GO_SVC_BASE_URL}/v1/orgs/acme%20%2F%20eu/mentions?q=ada&projectId=project%2F1&limit=8`,
        "GET",
      ],
      [`${DEFAULT_GO_SVC_BASE_URL}/v1/me`, "GET"],
      [`${DEFAULT_GO_SVC_BASE_URL}/v1/me/preferences`, "PATCH"],
      [`${DEFAULT_GO_SVC_BASE_URL}/v1/me`, "PATCH"],
    ]);
  });
  it("marks an MQM error on a project translation without a finding", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        Response.json({ finding: { id: "finding-1", runId: "run-1" } }, { status: 201 }),
      );
    const client = clientWith(fetchMock);

    const result = await client.qaReport.project.annotateTranslation("acme", "project_1", {
      translationKeyId: "key-1",
      targetLocale: "de-DE",
      dimension: "accuracy",
      subcategory: "mistranslation",
      severity: "major",
      spanStart: 6,
      spanEnd: 10,
      comment: "Wrong word",
    });

    expect(result).toEqual({ finding: { id: "finding-1", runId: "run-1" } });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(
      `${DEFAULT_GO_SVC_BASE_URL}/v1/orgs/acme/projects/project_1/qa-reports/annotations`,
    );
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body as string)).toEqual({
      translationKeyId: "key-1",
      targetLocale: "de-DE",
      dimension: "accuracy",
      subcategory: "mistranslation",
      severity: "major",
      spanStart: 6,
      spanEnd: 10,
      comment: "Wrong word",
    });
  });

  it("surfaces the reason go-svc refuses a translation annotation", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        Response.json(
          { error: "qa_segment_not_scanned", message: "Run a new scan" },
          { status: 409 },
        ),
      );
    const client = clientWith(fetchMock);

    const error = await client.qaReport.project
      .annotateTranslation("acme", "project_1", {
        translationKeyId: "key-1",
        targetLocale: "de-DE",
        dimension: "style",
        severity: "minor",
      })
      .catch((cause: unknown) => cause);

    expect(error).toBeInstanceOf(GoSvcClientError);
    expect(error).toMatchObject({ code: "qa_segment_not_scanned", status: 409 });
  });
});
