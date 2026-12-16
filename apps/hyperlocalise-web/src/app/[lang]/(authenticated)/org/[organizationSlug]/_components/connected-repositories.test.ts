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

import { listConnectedRepositories } from "./connected-repositories";

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status });
}

function setup(input: { github: Response; gitlab: Response; bitbucket: unknown }) {
  const client = {
    api: {
      orgs: {
        ":organizationSlug": {
          "github-installation": { repositories: { $get: async () => input.github } },
          gitlab: { projects: { $get: async () => input.gitlab } },
        },
      },
    },
  } as never;
  const listBitbucketRepositories = vi.fn();
  if (input.bitbucket instanceof Error) {
    listBitbucketRepositories.mockRejectedValue(input.bitbucket);
  } else {
    listBitbucketRepositories.mockResolvedValue(input.bitbucket);
  }
  return { run: () => listConnectedRepositories(client, { listBitbucketRepositories }, "acme") };
}

const bitbucket = {
  connected: true,
  repositories: [{ uuid: "{a}", fullName: "acme/web", mainBranch: null }],
};

describe("listConnectedRepositories", () => {
  it("joins the three providers and drops what cannot be used", async () => {
    const github = { name: "app", defaultBranch: "main" };
    const { run } = setup({
      github: json({
        repositories: [
          { ...github, fullName: "acme/app", enabled: true, archived: false },
          { ...github, fullName: "acme/off", enabled: false, archived: false },
          { ...github, fullName: "acme/old", enabled: true, archived: true },
        ],
      }),
      gitlab: json({
        projects: [
          { name: "docs", pathWithNamespace: "acme/docs", defaultBranch: "main", archived: false },
          { name: "old", pathWithNamespace: "acme/old", defaultBranch: "main", archived: true },
        ],
      }),
      bitbucket,
    });

    expect((await run()).map((repository) => repository.selectionKey)).toEqual([
      "github:acme/app",
      "gitlab:acme/docs",
      "bitbucket:acme/web",
    ]);
  });

  it("leaves out a provider that fails", async () => {
    const withoutBitbucket = setup({
      github: json({ repositories: [] }),
      gitlab: json({}, 503),
      bitbucket: new Error("down"),
    });
    await expect(withoutBitbucket.run()).resolves.toEqual([]);

    const onlyBitbucket = setup({ github: json({}, 403), gitlab: json({}, 503), bitbucket });
    await expect(onlyBitbucket.run()).resolves.toHaveLength(1);
  });

  it("fails when every provider fails", async () => {
    const { run } = setup({
      github: json({ error: "down" }, 503),
      gitlab: json({}, 503),
      bitbucket: new Error("down"),
    });
    await expect(run()).rejects.toThrow();
  });
});
