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

const { countSuggestions } = vi.hoisted(() => ({ countSuggestions: vi.fn() }));

vi.mock("@/lib/go-svc/go-svc-server-client", () => ({
  createGoSvcServerClient: () => ({ memory: { countSuggestions } }),
}));

import { countShownMemoryMatches } from "./count-shown-memory-matches";

const shownTo = {
  userId: "user-1",
  projectId: "project-1",
  targetLocale: "fr-FR",
  key: "menu.open",
  sourceText: "Open",
};
const native = {
  segmentRef: { kind: "native" as const, memoryId: "memory-1", entryId: "entry-1" },
};
const external = {
  segmentRef: {
    kind: "external" as const,
    providerKind: "crowdin" as const,
    resourceId: "1",
    externalResourceId: "2",
    externalSegmentId: "3",
  },
};

describe("countShownMemoryMatches", () => {
  beforeEach(() => {
    countSuggestions.mockReset().mockResolvedValue(undefined);
  });

  it("counts the workspace's own entries, after the response", async () => {
    const deferred: Array<() => Promise<unknown>> = [];
    countShownMemoryMatches(shownTo, [native, external, {}], (task) => deferred.push(task));
    expect(countSuggestions).not.toHaveBeenCalled();

    await deferred[0]!();
    expect(countSuggestions).toHaveBeenCalledWith(
      { ...shownTo, entryIds: ["entry-1"] },
      { signal: expect.any(AbortSignal) },
    );
  });

  it("asks nothing when no entry of the workspace was listed", () => {
    const defer = vi.fn();
    countShownMemoryMatches(shownTo, [external], defer);
    expect(defer).not.toHaveBeenCalled();
  });

  it("does not throw when go-svc cannot count", async () => {
    countSuggestions.mockRejectedValue(new Error("unavailable"));
    const deferred: Array<() => Promise<unknown>> = [];
    countShownMemoryMatches(shownTo, [native], (task) => deferred.push(task));
    await expect(deferred[0]!()).resolves.toBeUndefined();
  });
});
