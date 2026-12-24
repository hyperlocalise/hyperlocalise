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
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

vi.mock("@/lib/log", async () => {
  const { createTestLogger } = await import("@/test/create-test-logger");
  return { createLogger: () => createTestLogger() };
});

import { listBitbucketRepositories } from "./client";

const WORKSPACES = {
  values: [{ workspace: { slug: "acme" } }, { workspace: { slug: "harbour" } }],
};

function repository(fullName: string, updatedOn: string) {
  return {
    uuid: `{${fullName}}`,
    full_name: fullName,
    name: fullName.split("/")[1],
    mainbranch: { name: "main" },
    updated_on: updatedOn,
  };
}

/** Answers by path, with 404 for the rest, as Bitbucket does for its removed list. */
function stubBitbucket(answers: Record<string, { status?: number; body?: unknown }>) {
  const fetchMock = vi.fn(async (url: URL) => {
    const { status = 200, body = {} } = answers[url.pathname] ?? { status: 404 };
    return new Response(JSON.stringify(body), { status });
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("listBitbucketRepositories", () => {
  it("lists the repositories of every workspace, the newest change first", async () => {
    const fetchMock = stubBitbucket({
      "/2.0/user/workspaces": { body: WORKSPACES },
      "/2.0/repositories/acme": {
        body: {
          values: [
            repository("acme/web", "2026-03-01T00:00:00.000000+00:00"),
            repository("acme/docs", "2026-01-01T00:00:00.000000+00:00"),
          ],
        },
      },
      "/2.0/repositories/harbour": {
        body: { values: [repository("harbour/shop", "2026-02-01T00:00:00.000000+00:00")] },
      },
    });

    const result = await listBitbucketRepositories({ accessToken: "token" });

    expect(result).toMatchObject({
      ok: true,
      value: [{ fullName: "acme/web" }, { fullName: "harbour/shop" }, { fullName: "acme/docs" }],
    });
    const listed = fetchMock.mock.calls.map(([url]) => url).slice(1);
    expect(listed.map((url) => url.searchParams.get("role"))).toEqual(["member", "member"]);
  });

  it("leaves out a workspace that refuses the account", async () => {
    stubBitbucket({
      "/2.0/user/workspaces": { body: WORKSPACES },
      "/2.0/repositories/acme": { status: 403 },
      "/2.0/repositories/harbour": {
        body: { values: [repository("harbour/shop", "2026-02-01T00:00:00.000000+00:00")] },
      },
    });

    await expect(listBitbucketRepositories({ accessToken: "token" })).resolves.toMatchObject({
      ok: true,
      value: [{ fullName: "harbour/shop" }],
    });
  });

  it.each([
    ["every workspace refuses the account", 403, 403, "bitbucket_forbidden"],
    ["a workspace has an outage", 200, 503, "bitbucket_request_failed"],
  ])("fails when %s", async (_, acme, harbour, code) => {
    stubBitbucket({
      "/2.0/user/workspaces": { body: WORKSPACES },
      "/2.0/repositories/acme": { status: acme, body: { values: [] } },
      "/2.0/repositories/harbour": { status: harbour },
    });

    await expect(listBitbucketRepositories({ accessToken: "token" })).resolves.toMatchObject({
      ok: false,
      error: { code },
    });
  });

  it("is empty for an account without a workspace", async () => {
    stubBitbucket({ "/2.0/user/workspaces": { body: { values: [] } } });

    await expect(listBitbucketRepositories({ accessToken: "token" })).resolves.toMatchObject({
      ok: true,
      value: [],
    });
  });
});
