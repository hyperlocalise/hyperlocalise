import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { isErr, isOk } from "@/lib/primitives/result/results";
import type { GitLabForwardInput } from "@/lib/go-svc/go-svc-gitlab-api";

import { createGitLabContentSyncReader } from "./content-sync-reader";

const { forwardMock } = vi.hoisted(() => ({
  forwardMock: vi.fn(),
}));

vi.mock("@/lib/go-svc/go-svc-server-client", () => ({
  createGoSvcServerClient: () => ({ gitlab: { forward: forwardMock } }),
}));

const access = { accessToken: "token", baseUrl: null };

function reader() {
  return createGitLabContentSyncReader({ access, pathWithNamespace: "acme/web" });
}

function forwardedPaths() {
  return forwardMock.mock.calls.map((call) => {
    const input = call[0] as GitLabForwardInput;
    const query = input.query ? `?${input.query}` : "";
    return `${input.baseUrl}${input.path}${query}`;
  });
}

function forwardJson(value: unknown, status = 200) {
  return {
    status,
    body: Buffer.from(JSON.stringify(value)),
    contentType: "application/json",
  };
}

describe("createGitLabContentSyncReader", () => {
  beforeEach(() => {
    forwardMock.mockReset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("resolves the default branch's head when no branch is set", async () => {
    forwardMock
      .mockResolvedValueOnce(
        forwardJson({
          id: 7,
          name: "web",
          path_with_namespace: "acme/web",
          http_url_to_repo: "https://gitlab.com/acme/web.git",
          default_branch: "develop",
        }),
      )
      .mockResolvedValueOnce(
        forwardJson({ name: "develop", commit: { id: "abc", message: "Texts\n" } }),
      );

    const head = await reader().resolveBranchHead({ branch: "" });
    expect(isOk(head) && head.value).toEqual({
      branch: "develop",
      commitSha: "abc",
      parentCommitShas: [],
      message: "Texts\n",
    });
    expect(forwardedPaths()).toEqual([
      "https://gitlab.com/api/v4/projects/acme%2Fweb",
      "https://gitlab.com/api/v4/projects/acme%2Fweb/repository/branches/develop",
    ]);
  });

  it("lists the paths a commit touches, added and removed alike", async () => {
    forwardMock.mockResolvedValueOnce(
      forwardJson([
        { old_path: "locales/fr.json", new_path: "locales/fr.json" },
        { old_path: "locales/old.json", new_path: "locales/new.json" },
      ]),
    );
    const paths = await reader().listCommitPaths({ commitSha: "def" });
    expect(isOk(paths) && paths.value).toEqual([
      "locales/fr.json",
      "locales/new.json",
      "locales/old.json",
    ]);
    expect(forwardedPaths()).toEqual([
      "https://gitlab.com/api/v4/projects/acme%2Fweb/repository/commits/def/diff?per_page=100&page=1",
    ]);

    // More pages than are read: the commit's paths are unknown rather than an error.
    const page = Array.from({ length: 100 }, (_, i) => ({ old_path: `f${i}`, new_path: `f${i}` }));
    forwardMock.mockImplementation(async () => forwardJson(page));
    const tooMany = await reader().listCommitPaths({ commitSha: "def" });
    expect(isOk(tooMany) && tooMany.value).toBeNull();
  });

  it("reports a branch the repository doesn't have", async () => {
    forwardMock.mockResolvedValueOnce({ status: 404, body: Buffer.from("{}"), contentType: null });

    const head = await reader().resolveBranchHead({ branch: "release/1" });
    expect(isErr(head) && head.error.code).toBe("content_sync_branch_not_found");
  });

  it("lists blobs under a folder across pages and treats a missing folder as empty", async () => {
    const page = (entries: unknown[]) => forwardJson(entries);
    const blob = (path: string) => ({ id: `id-${path}`, type: "blob", path });
    const firstPage = Array.from({ length: 100 }, (_, index) => blob(`locales/${index}.json`));
    forwardMock
      .mockResolvedValueOnce(page(firstPage))
      .mockResolvedValueOnce(
        page([{ id: "tree", type: "tree", path: "locales/sub" }, blob("locales/sub/en.json")]),
      )
      .mockResolvedValueOnce({ status: 404, body: Buffer.from("{}"), contentType: null });

    const files = await reader().listFiles({ commitSha: "abc", folder: "/locales/" });
    expect(isOk(files) && files.value).toHaveLength(101);
    expect(isOk(files) && files.value.at(-1)).toEqual({
      path: "locales/sub/en.json",
      contentId: "id-locales/sub/en.json",
    });
    const urls = forwardedPaths();
    expect(urls[0]).toContain(
      "/repository/tree?ref=abc&recursive=true&per_page=100&page=1&path=locales",
    );
    expect(urls[1]).toContain("page=2");

    const missing = await reader().listFiles({ commitSha: "abc", folder: "nope" });
    expect(isOk(missing) && missing.value).toEqual([]);

    forwardMock.mockReset();
    forwardMock.mockImplementation(async (input: GitLabForwardInput) =>
      String(input.query).includes("page=2")
        ? { status: 404, body: Buffer.from("{}"), contentType: null }
        : page(firstPage),
    );
    const lostAccess = await reader().listFiles({ commitSha: "abc", folder: "locales" });
    expect(isErr(lostAccess) && lostAccess.error.code).toBe("content_sync_repository_not_found");

    let served = 0;
    forwardMock.mockReset();
    forwardMock.mockImplementation(async () => (served++ < 100 ? page(firstPage) : page([])));
    const exactlyTheCap = await reader().listFiles({ commitSha: "abc", folder: "locales" });
    expect(isOk(exactlyTheCap) && exactlyTheCap.value).toHaveLength(10_000);

    served = 0;
    forwardMock.mockReset();
    forwardMock.mockImplementation(async () =>
      served++ < 100 ? page(firstPage) : page([blob("locales/one-more.json")]),
    );
    const oneOver = await reader().listFiles({ commitSha: "abc", folder: "locales" });
    expect(isErr(oneOver) && oneOver.error.code).toBe("content_sync_provider_failed");

    forwardMock.mockReset();
    forwardMock.mockImplementation(async () => page(firstPage));
    const endless = await reader().listFiles({ commitSha: "abc", folder: "locales" });
    expect(isErr(endless) && endless.error).toMatchObject({
      code: "content_sync_provider_failed",
      message: expect.stringContaining("more than 10000 entries"),
    });
  });

  it("reads a file's raw bytes at the commit", async () => {
    forwardMock.mockResolvedValueOnce({
      status: 200,
      body: Buffer.from([0xe2, 0x82, 0xac, 0xff]),
      contentType: "application/octet-stream",
    });

    const bytes = await reader().readFile({ commitSha: "abc", path: "locales/en.json" });
    expect(isOk(bytes) && [...bytes.value]).toEqual([0xe2, 0x82, 0xac, 0xff]);
    expect(forwardedPaths()).toEqual([
      "https://gitlab.com/api/v4/projects/acme%2Fweb/repository/files/locales%2Fen.json/raw?ref=abc",
    ]);
    expect(forwardMock.mock.calls[0]?.[0]).toMatchObject({
      accept: "*/*",
      accessToken: "token",
    });
  });

  it("turns a refused token into a connection problem", async () => {
    forwardMock.mockResolvedValueOnce({
      status: 401,
      body: Buffer.from("{}"),
      contentType: "application/json",
    });

    const bytes = await reader().readFile({ commitSha: "abc", path: "locales/en.json" });
    expect(isErr(bytes) && bytes.error.code).toBe("content_sync_connection_required");
  });
});
