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

import { err, isErr, isOk, ok } from "@/lib/primitives/result/results";

const mocks = vi.hoisted(() => ({
  loadBitbucketAccess: vi.fn(),
  getBitbucketRepository: vi.fn(),
}));

vi.mock("@/lib/bitbucket/pipes", () => ({
  loadBitbucketAccess: (...args: unknown[]) => mocks.loadBitbucketAccess(...args),
}));

vi.mock("@/lib/bitbucket/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/bitbucket/client")>();
  return {
    ...actual,
    getBitbucketRepository: (...args: unknown[]) => mocks.getBitbucketRepository(...args),
  };
});

import type { ContentSyncConfig } from "./content-sync-types";
import { resolveBitbucketRepository } from "./execute-bitbucket-content-sync";

const syncConfig: ContentSyncConfig = {
  provider: "bitbucket",
  connectionId: "{repo-1}",
  resourceKey: "acme/site",
  providerFolder: "locales",
  projectFolder: "bitbucket/acme/site",
  pathTemplate: "{{locale}}.json",
};

describe("resolveBitbucketRepository", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("forwards the workspace connection error", async () => {
    mocks.loadBitbucketAccess.mockResolvedValue(
      err({ code: "bitbucket_not_connected", message: "Connect Bitbucket in Integrations." }),
    );

    const result = await resolveBitbucketRepository({
      organizationId: "org-1",
      syncConfig,
    });

    expect(isErr(result)).toBe(true);
    if (isErr(result)) {
      expect(result.error).toEqual({
        code: "content_sync_connection_required",
        message: "Connect Bitbucket in Integrations.",
      });
    }
    expect(mocks.getBitbucketRepository).not.toHaveBeenCalled();
  });

  it("refuses a path that now names a different repository", async () => {
    mocks.loadBitbucketAccess.mockResolvedValue(ok({ accessToken: "bb-token" }));
    mocks.getBitbucketRepository.mockResolvedValue(
      ok({
        uuid: "{repo-2}",
        fullName: "acme/site",
        name: "site",
        mainBranch: "main",
      }),
    );

    const result = await resolveBitbucketRepository({
      organizationId: "org-1",
      syncConfig,
    });

    expect(isErr(result)).toBe(true);
    if (isErr(result)) {
      expect(result.error.code).toBe("content_sync_connection_required");
      expect(result.error.message).toContain("not the one chosen");
    }
    expect(mocks.getBitbucketRepository).toHaveBeenCalledWith({
      accessToken: "bb-token",
      fullName: "acme/site",
    });
  });

  it("maps Bitbucket not-found, auth, and transport errors", async () => {
    mocks.loadBitbucketAccess.mockResolvedValue(ok({ accessToken: "bb-token" }));

    mocks.getBitbucketRepository.mockResolvedValue(
      err({ code: "bitbucket_not_found", message: "Bitbucket could not find that." }),
    );
    const missing = await resolveBitbucketRepository({ organizationId: "org-1", syncConfig });
    expect(isErr(missing) && missing.error.message).toContain("can't see this repository");

    mocks.getBitbucketRepository.mockResolvedValue(
      err({
        code: "bitbucket_unauthorized",
        message: "Bitbucket refused the workspace's connection.",
      }),
    );
    const unauthorized = await resolveBitbucketRepository({ organizationId: "org-1", syncConfig });
    expect(isErr(unauthorized) && unauthorized.error.message).toContain("Reconnect Bitbucket");

    mocks.getBitbucketRepository.mockResolvedValue(
      err({ code: "bitbucket_request_failed", message: "Bitbucket request failed.", status: 503 }),
    );
    const down = await resolveBitbucketRepository({ organizationId: "org-1", syncConfig });
    expect(isErr(down) && down.error.message).toContain("couldn't be reached");
  });

  it("accepts the repository when the uuid still matches", async () => {
    mocks.loadBitbucketAccess.mockResolvedValue(ok({ accessToken: "bb-token" }));
    mocks.getBitbucketRepository.mockResolvedValue(
      ok({
        uuid: "{repo-1}",
        fullName: "acme/site",
        name: "site",
        mainBranch: "main",
      }),
    );

    const result = await resolveBitbucketRepository({
      organizationId: "org-1",
      syncConfig,
    });

    expect(isOk(result)).toBe(true);
    if (isOk(result)) {
      expect(result.value.reader).toBeDefined();
      expect(result.value.writer).toBeDefined();
    }
  });
});
