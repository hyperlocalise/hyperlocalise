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

const releaseFlagRunMocks = vi.hoisted(() => ({
  contentEditorAllFiles: vi.fn(),
  sandboxVcrImage: vi.fn(),
  qaSandboxVcrImage: vi.fn(),
  catAdaptiveWorkspace: vi.fn(),
  catDockingWorkspace: vi.fn(),
}));

vi.mock("./workos-adapter", () => ({
  workosAdapter: vi.fn(),
}));

vi.mock("flags/next", () => ({
  flag: (definition: { key: string }) => {
    const run =
      definition.key === "release-sandbox-vcr-image"
        ? releaseFlagRunMocks.sandboxVcrImage
        : definition.key === "release-qa-sandbox-vcr-image"
          ? releaseFlagRunMocks.qaSandboxVcrImage
          : definition.key === "release-content-editor-adaptive-workspace"
            ? releaseFlagRunMocks.catAdaptiveWorkspace
            : definition.key === "release-content-editor-docking-workspace"
              ? releaseFlagRunMocks.catDockingWorkspace
              : releaseFlagRunMocks.contentEditorAllFiles;
    return Object.assign(vi.fn(), {
      run,
      key: definition.key,
    });
  },
}));

import {
  isHyperlocaliseSandboxVcrImageEnabledForScope,
  isReleaseCatAdaptiveWorkspaceEnabled,
  isReleaseCatDockingWorkspaceEnabled,
  isReleaseContentEditorAllFilesEnabled,
  isReleaseQaSandboxVcrImageEnabled,
  isReleaseSandboxVcrImageEnabled,
} from "./release-flags";

describe("isReleaseContentEditorAllFilesEnabled", () => {
  it("passes providerKind into flag.run identify entities", async () => {
    releaseFlagRunMocks.contentEditorAllFiles.mockResolvedValue(true);

    await expect(isReleaseContentEditorAllFilesEnabled("crowdin")).resolves.toBe(true);

    expect(releaseFlagRunMocks.contentEditorAllFiles).toHaveBeenCalledWith({
      identify: { providerKind: "crowdin" },
    });
  });

  it("normalizes omitted providerKind to null for native projects", async () => {
    releaseFlagRunMocks.contentEditorAllFiles.mockResolvedValue(true);

    await expect(isReleaseContentEditorAllFilesEnabled()).resolves.toBe(true);

    expect(releaseFlagRunMocks.contentEditorAllFiles).toHaveBeenCalledWith({
      identify: { providerKind: null },
    });
  });

  it("returns false when flag evaluation throws", async () => {
    releaseFlagRunMocks.contentEditorAllFiles.mockRejectedValue(new Error("flags unavailable"));

    await expect(isReleaseContentEditorAllFilesEnabled("crowdin")).resolves.toBe(false);
  });
});

describe("isReleaseQaSandboxVcrImageEnabled", () => {
  it("returns the flag.run result", async () => {
    releaseFlagRunMocks.qaSandboxVcrImage.mockResolvedValue(true);

    await expect(isReleaseQaSandboxVcrImageEnabled()).resolves.toBe(true);

    expect(releaseFlagRunMocks.qaSandboxVcrImage).toHaveBeenCalledWith({ identify: {} });
  });
});

describe("isHyperlocaliseSandboxVcrImageEnabledForScope", () => {
  it("enables QA scope when either sandbox or QA release gate is on", async () => {
    releaseFlagRunMocks.sandboxVcrImage.mockResolvedValue(false);
    releaseFlagRunMocks.qaSandboxVcrImage.mockResolvedValue(true);

    await expect(isHyperlocaliseSandboxVcrImageEnabledForScope("qa")).resolves.toBe(true);
  });

  it("uses only the global gate for default scope", async () => {
    releaseFlagRunMocks.sandboxVcrImage.mockResolvedValue(false);
    releaseFlagRunMocks.qaSandboxVcrImage.mockResolvedValue(true);

    await expect(isHyperlocaliseSandboxVcrImageEnabledForScope("default")).resolves.toBe(false);
  });
});

describe("isReleaseSandboxVcrImageEnabled", () => {
  it("returns the flag.run result", async () => {
    releaseFlagRunMocks.sandboxVcrImage.mockResolvedValue(true);

    await expect(isReleaseSandboxVcrImageEnabled()).resolves.toBe(true);

    expect(releaseFlagRunMocks.sandboxVcrImage).toHaveBeenCalledWith({ identify: {} });
  });

  it("returns false when flag evaluation throws", async () => {
    releaseFlagRunMocks.sandboxVcrImage.mockRejectedValue(new Error("flags unavailable"));

    await expect(isReleaseSandboxVcrImageEnabled()).resolves.toBe(false);
  });
});

describe("isReleaseCatAdaptiveWorkspaceEnabled", () => {
  it("passes WorkOS organization and user identity when auth context is provided", async () => {
    releaseFlagRunMocks.catAdaptiveWorkspace.mockImplementation(
      async (options: { identify: () => unknown }) => {
        const identity = options.identify();
        expect(identity).toEqual({
          user: { id: "user_test_123" },
          organization: { id: "org_test_456" },
        });
        return true;
      },
    );

    const mockAuth = {
      user: { workosUserId: "user_test_123" },
      activeOrganization: { workosOrganizationId: "org_test_456" },
    };

    await expect(isReleaseCatAdaptiveWorkspaceEnabled(mockAuth as any)).resolves.toBe(true);
  });

  it("passes empty identify when auth context is omitted", async () => {
    releaseFlagRunMocks.catAdaptiveWorkspace.mockImplementation(
      async (options: { identify: () => unknown }) => {
        const identity = options.identify();
        expect(identity).toEqual({});
        return true;
      },
    );

    await expect(isReleaseCatAdaptiveWorkspaceEnabled()).resolves.toBe(true);
  });

  it("returns false when flag evaluation throws", async () => {
    releaseFlagRunMocks.catAdaptiveWorkspace.mockRejectedValue(new Error("flag error"));

    await expect(isReleaseCatAdaptiveWorkspaceEnabled()).resolves.toBe(false);
  });
});

describe("isReleaseCatDockingWorkspaceEnabled", () => {
  it("passes WorkOS organization and user identity when auth context is provided", async () => {
    releaseFlagRunMocks.catDockingWorkspace.mockImplementation(
      async (options: { identify: () => unknown }) => {
        expect(options.identify()).toEqual({
          user: { id: "user_test_123" },
          organization: { id: "org_test_456" },
        });
        return true;
      },
    );

    const mockAuth = {
      user: { workosUserId: "user_test_123" },
      activeOrganization: { workosOrganizationId: "org_test_456" },
    };

    await expect(isReleaseCatDockingWorkspaceEnabled(mockAuth as any)).resolves.toBe(true);
  });

  it("returns false when flag evaluation throws", async () => {
    releaseFlagRunMocks.catDockingWorkspace.mockRejectedValue(new Error("flag error"));

    await expect(isReleaseCatDockingWorkspaceEnabled()).resolves.toBe(false);
  });
});
