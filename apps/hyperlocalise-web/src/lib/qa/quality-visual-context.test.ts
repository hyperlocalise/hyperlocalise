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

const mocks = vi.hoisted(() => ({ rows: vi.fn(), read: vi.fn() }));

vi.mock("@/lib/database/client", async () => {
  const query: Record<string, unknown> = {
    from: () => query,
    innerJoin: () => query,
    where: () => query,
    orderBy: mocks.rows,
  };
  return { schema: await import("@/lib/database/schema"), db: { select: () => query } };
});
vi.mock("@/lib/file-storage/stored-file-store", () => ({
  getStoredFileStore: () => ({ read: mocks.read }),
}));

import { loadQeVisualContext, QE_VISUAL_MAX_IMAGE_BYTES } from "./quality-visual-context";

function binding(key: string, screenshot: string, overrides: Record<string, unknown> = {}) {
  return {
    translationKeyId: key,
    screenshotId: screenshot,
    contentType: "image/png",
    figmaNodeId: null,
    name: null,
    markerLeft: null,
    markerTop: null,
    markerWidth: null,
    markerHeight: null,
    storedFileId: `file_${screenshot}`,
    storedFileOrganizationId: "org_1",
    storageKey: `screenshots/${screenshot}.png`,
    ...overrides,
  };
}

function load(...translationKeyIds: string[]) {
  return loadQeVisualContext({
    organizationId: "org_1",
    projectId: "project_1",
    translationKeyIds,
  });
}

beforeEach(() => {
  mocks.rows.mockReset();
  mocks.read.mockReset();
  mocks.read.mockImplementation(async () => ({ body: new Response("image").body }));
});

describe("loadQeVisualContext", () => {
  it("reads nothing without keys", async () => {
    await expect(load()).resolves.toEqual(new Map());
    expect(mocks.rows).not.toHaveBeenCalled();
  });

  it("reads each screenshot once, by its stored file", async () => {
    mocks.rows.mockResolvedValue([
      binding("key_1", "shot_1", {
        figmaNodeId: "1:2",
        name: "Checkout",
        markerLeft: 1,
        markerTop: 2,
        markerWidth: 3,
        markerHeight: 4,
      }),
      binding("key_1", "shot_2"),
      binding("key_2", "shot_1"),
    ]);

    const contexts = await load("key_1", "key_2");

    expect(mocks.read.mock.calls).toEqual([
      [{ id: "file_shot_1", organizationId: "org_1", storageKey: "screenshots/shot_1.png" }],
    ]);
    expect(contexts.get("key_1")).toMatchObject({
      screenshotId: "shot_1",
      marker: { left: 1, top: 2, width: 3, height: 4 },
      figmaFrame: "Checkout",
    });
    expect(contexts.get("key_2")).toMatchObject({ marker: null, figmaFrame: null });
    expect(new TextDecoder().decode(contexts.get("key_2")?.data as Uint8Array)).toBe("image");
  });

  it("leaves out screenshots that are gone, too large or cannot be read", async () => {
    mocks.rows.mockResolvedValue([
      binding("gone", "shot_1"),
      binding("large", "shot_2"),
      binding("failed", "shot_3"),
      binding("good", "shot_4"),
    ]);
    mocks.read.mockImplementation(async ({ id }: { id: string }) => {
      if (id === "file_shot_1") return null;
      if (id === "file_shot_2") {
        return { body: new Response(new Uint8Array(QE_VISUAL_MAX_IMAGE_BYTES + 1)).body };
      }
      if (id === "file_shot_3") throw new Error("storage unavailable");
      return { body: new Response("image").body };
    });

    const contexts = await load("gone", "large", "failed", "good");
    expect([...contexts.keys()]).toEqual(["good"]);
  });
});
