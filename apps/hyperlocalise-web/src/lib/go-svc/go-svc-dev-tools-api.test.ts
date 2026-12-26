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

import { GoSvcDevToolsApi } from "./go-svc-dev-tools-api";
import { GoSvcRequest } from "./go-svc-request";

function createApi(status = 200) {
  const fetch = vi.fn(
    async (_input: string | URL | Request, _init?: RequestInit) =>
      new Response(status === 204 ? null : JSON.stringify({ ok: true }), { status }),
  );
  const request = new GoSvcRequest({
    baseUrl: "https://go-svc.test",
    getAccessToken: async () => "token",
    fetch: fetch as unknown as typeof globalThis.fetch,
  });
  return { api: new GoSvcDevToolsApi(request), fetch };
}

const ORG = "acme/co";

type Case = {
  name: string;
  call: (api: GoSvcDevToolsApi) => Promise<unknown>;
  method: string;
  path: string;
  body?: unknown;
  status?: number;
};

const cases: Case[] = [
  {
    name: "getBitbucketConnection",
    call: (api) => api.getBitbucketConnection(ORG),
    method: "GET",
    path: "bitbucket/connection",
  },
  {
    name: "bitbucketAuthorizeUrl",
    call: (api) => api.bitbucketAuthorizeUrl(ORG),
    method: "GET",
    path: "bitbucket/connection/authorize-url",
  },
  {
    name: "disconnectBitbucket",
    call: (api) => api.disconnectBitbucket(ORG),
    method: "DELETE",
    path: "bitbucket/connection",
    status: 204,
  },
  {
    name: "listBitbucketRepositories",
    call: (api) => api.listBitbucketRepositories(ORG),
    method: "GET",
    path: "bitbucket/repositories",
  },
  {
    name: "listLinearTeams",
    call: (api) => api.listLinearTeams(ORG),
    method: "GET",
    path: "linear/teams",
  },
  {
    name: "createLinearQaFindingIssues",
    call: (api) => api.createLinearQaFindingIssues(ORG, { teamId: "t1", findingIds: ["f1"] }),
    method: "POST",
    path: "linear/qa-finding-issues",
    body: { teamId: "t1", findingIds: ["f1"] },
    status: 201,
  },
  {
    name: "listJiraProjects",
    call: (api) => api.listJiraProjects(ORG),
    method: "GET",
    path: "jira/projects",
  },
  {
    name: "createJiraQaFindingIssues",
    call: (api) =>
      api.createJiraQaFindingIssues(ORG, { siteId: "s1", jiraProjectId: "1", findingIds: ["f1"] }),
    method: "POST",
    path: "jira/qa-finding-issues",
    body: { siteId: "s1", jiraProjectId: "1", findingIds: ["f1"] },
    status: 201,
  },
  {
    name: "createJiraQueryIssue",
    call: (api) =>
      api.createJiraQueryIssue(ORG, {
        siteId: "s1",
        jiraProjectId: "1",
        projectId: "p1",
        queryId: "q1",
      }),
    method: "POST",
    path: "jira/query-issues",
    body: { siteId: "s1", jiraProjectId: "1", projectId: "p1", queryId: "q1" },
    status: 201,
  },
  {
    name: "listFigmaConnections",
    call: (api) => api.listFigmaConnections(ORG),
    method: "GET",
    path: "figma-connections",
  },
  {
    name: "createFigmaConnection",
    call: (api) => api.createFigmaConnection(ORG, { displayName: "Figma", apiKeyId: "k1" }),
    method: "POST",
    path: "figma-connections",
    body: { displayName: "Figma", apiKeyId: "k1" },
    status: 201,
  },
  {
    name: "deleteFigmaConnection",
    call: (api) => api.deleteFigmaConnection(ORG, "c 1"),
    method: "DELETE",
    path: "figma-connections/c%201",
    status: 204,
  },
  {
    name: "regenerateFigmaConnectionToken",
    call: (api) => api.regenerateFigmaConnectionToken(ORG, "c 1"),
    method: "POST",
    path: "figma-connections/c%201/regenerate-token",
  },
  {
    name: "getEmailAgent",
    call: (api) => api.getEmailAgent(ORG),
    method: "GET",
    path: "agent-email",
  },
  {
    name: "updateEmailAgent",
    call: (api) => api.updateEmailAgent(ORG, { enabled: true }),
    method: "PATCH",
    path: "agent-email",
    body: { enabled: true },
  },
];

describe("GoSvcDevToolsApi", () => {
  it.each(cases)("$name calls $method $path", async ({ call, method, path, body, status }) => {
    const { api, fetch } = createApi(status);

    await call(api);

    const [url, init] = fetch.mock.calls[0]!;
    expect(url instanceof Request ? url.url : url.toString()).toBe(
      `https://go-svc.test/v1/orgs/acme%2Fco/${path}`,
    );
    expect(init?.method).toBe(method);
    expect(init?.body).toBe(body === undefined ? undefined : JSON.stringify(body));
  });
});

describe("createWorkflowIssue", () => {
  it("calls the internal route with the service token", async () => {
    const fetch = vi.fn(
      async (_input: string | URL | Request, _init?: RequestInit) =>
        new Response(JSON.stringify({ issue: {} }), { status: 201 }),
    );
    const api = new GoSvcDevToolsApi(
      new GoSvcRequest({
        baseUrl: "https://go-svc.test",
        getServiceToken: () => "service-token",
        fetch: fetch as unknown as typeof globalThis.fetch,
      }),
    );
    const body = {
      organizationId: "org_1",
      workosUserId: "user_1",
      destination: "LOC",
      title: "Late files",
      description: "",
      priority: "",
    };

    await api.createWorkflowIssue("jira", body);

    const [url, init] = fetch.mock.calls[0]!;
    expect(url).toBe("https://go-svc.test/internal/issue-trackers/jira/issues");
    expect(init?.method).toBe("POST");
    expect(init?.body).toBe(JSON.stringify(body));
    expect(new Headers(init?.headers).get("Authorization")).toBeNull();
  });
});
