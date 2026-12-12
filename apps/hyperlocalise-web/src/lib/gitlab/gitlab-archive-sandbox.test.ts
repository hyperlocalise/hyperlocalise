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

const { fetchGitLabArchiveViaGoSvcMock, extractTarGzFilesMock } = vi.hoisted(() => ({
  fetchGitLabArchiveViaGoSvcMock: vi.fn(),
  extractTarGzFilesMock: vi.fn(),
}));

vi.mock("./gitlab-egress", () => ({
  fetchGitLabArchiveViaGoSvc: fetchGitLabArchiveViaGoSvcMock,
  extractTarGzFiles: extractTarGzFilesMock,
}));

import { writeGitLabArchiveToSandbox } from "./gitlab-archive-sandbox";

describe("writeGitLabArchiveToSandbox", () => {
  const writeFiles = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    fetchGitLabArchiveViaGoSvcMock.mockResolvedValue({
      revision: "HEAD",
      archive: Buffer.from("fake"),
      fileCount: 2,
      depth: 1,
    });
    extractTarGzFilesMock.mockReturnValue([
      { path: "README.md", content: Buffer.from("# web"), mode: 0o644 },
      { path: ".git/HEAD", content: Buffer.from("ref: refs/heads/main\n"), mode: 0o644 },
    ]);
  });

  it("writes the archive under the folder it is given", async () => {
    const result = await writeGitLabArchiveToSandbox({
      sandbox: { writeFiles },
      baseUrl: "https://gitlab.com",
      accessToken: "token",
      repositoryFullName: "acme/web",
      revision: "HEAD",
      depth: 50,
      pathPrefix: ".hyperlocalise-repos/gitlab/acme/web/",
    });

    expect(result).toEqual({ depth: 1, fileCount: 2 });
    expect(fetchGitLabArchiveViaGoSvcMock).toHaveBeenCalledWith(
      expect.objectContaining({ repositoryFullName: "acme/web", revision: "HEAD", depth: 50 }),
    );
    expect(writeFiles.mock.calls).toEqual([
      [
        [
          {
            path: ".hyperlocalise-repos/gitlab/acme/web/README.md",
            content: Buffer.from("# web"),
            mode: 0o644,
          },
        ],
      ],
      [
        [
          {
            path: ".hyperlocalise-repos/gitlab/acme/web/.git/HEAD",
            content: Buffer.from("ref: refs/heads/main\n"),
            mode: 0o644,
          },
        ],
      ],
    ]);
  });

  it("writes at the working directory without a folder", async () => {
    await writeGitLabArchiveToSandbox({
      sandbox: { writeFiles },
      baseUrl: "https://gitlab.com",
      accessToken: "token",
      repositoryFullName: "acme/web",
      revision: "main",
      depth: 1,
    });

    expect(
      writeFiles.mock.calls.flatMap(([batch]) => batch.map((file: { path: string }) => file.path)),
    ).toEqual(["README.md", ".git/HEAD"]);
  });

  it("writes the work tree before .git and .git/HEAD last on its own", async () => {
    extractTarGzFilesMock.mockReturnValue([
      { path: ".git/HEAD", content: Buffer.from("ref: refs/heads/main\n"), mode: 0o644 },
      { path: ".git/objects/pack/p.pack", content: Buffer.from("pack"), mode: 0o644 },
      { path: ".github/ci.yml", content: Buffer.from("ci"), mode: 0o644 },
      { path: "src/index.ts", content: Buffer.from("x"), mode: 0o644 },
    ]);

    await writeGitLabArchiveToSandbox({
      sandbox: { writeFiles },
      baseUrl: "https://gitlab.com",
      accessToken: "token",
      repositoryFullName: "acme/web",
      revision: "main",
      depth: 1,
    });

    expect(
      writeFiles.mock.calls.map(([batch]) => batch.map((file: { path: string }) => file.path)),
    ).toEqual([[".github/ci.yml", "src/index.ts", ".git/objects/pack/p.pack"], [".git/HEAD"]]);
  });

  it("does not write .git/HEAD when an earlier write fails", async () => {
    writeFiles.mockRejectedValueOnce(new Error("sandbox timeout"));

    await expect(
      writeGitLabArchiveToSandbox({
        sandbox: { writeFiles },
        baseUrl: "https://gitlab.com",
        accessToken: "token",
        repositoryFullName: "acme/web",
        revision: "main",
        depth: 1,
      }),
    ).rejects.toThrow("sandbox timeout");

    const written = writeFiles.mock.calls.flatMap(([batch]) =>
      batch.map((file: { path: string }) => file.path),
    );
    expect(written).not.toContain(".git/HEAD");
  });

  it("writes large checkouts in batches", async () => {
    extractTarGzFilesMock.mockReturnValue(
      Array.from({ length: 250 }, (_, index) => ({
        path: `f${index}.txt`,
        content: Buffer.from("x"),
        mode: 0o644,
      })),
    );

    await writeGitLabArchiveToSandbox({
      sandbox: { writeFiles },
      baseUrl: "https://gitlab.com",
      accessToken: "token",
      repositoryFullName: "acme/web",
      revision: "main",
      depth: 1,
    });

    expect(writeFiles.mock.calls.map(([batch]) => batch.length)).toEqual([100, 100, 50]);
  });
});
