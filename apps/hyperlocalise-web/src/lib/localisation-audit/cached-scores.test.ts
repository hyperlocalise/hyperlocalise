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

const { cache, countsMock, envMock, leaderboardMock, revalidate } = vi.hoisted(() => ({
  cache: new Map<string, string>(),
  countsMock: vi.fn(),
  envMock: {} as { LOCALISATION_AUDIT_SCORES_CACHE_SECONDS?: unknown },
  leaderboardMock: vi.fn(),
  revalidate: [] as unknown[],
}));

vi.mock("@/lib/env", () => ({ env: envMock }));

// Like Next.js, keeps results as JSON.
vi.mock("next/cache", () => ({
  unstable_cache: (
    load: () => Promise<unknown>,
    keyParts: string[],
    options: { revalidate: unknown },
  ) => {
    revalidate.push(options.revalidate);
    return async () => {
      const key = keyParts.join();
      const hit = cache.get(key);
      if (hit !== undefined) return JSON.parse(hit);
      const value = await load();
      cache.set(key, JSON.stringify(value));
      return value;
    };
  },
}));

vi.mock("./page-reads", () => ({
  readLocalisationAuditScoreCounts: countsMock,
  readLocalisationAuditLeaderboard: leaderboardMock,
}));

import {
  getCachedLocalisationAuditStanding,
  listCachedLocalisationAuditLeaderboard,
} from "./cached-scores";

describe("cached localisation audit scores", () => {
  beforeEach(() => {
    cache.clear();
    countsMock.mockReset();
    leaderboardMock.mockReset();
  });

  it("ranks different audits from one read of the scores", async () => {
    countsMock.mockResolvedValue([
      { methodologyVersion: 2, score: 90, audits: 1 },
      { methodologyVersion: 2, score: 70, audits: 2 },
      { methodologyVersion: 2, score: 40, audits: 1 },
      { methodologyVersion: 1, score: 99, audits: 5 },
    ]);

    expect(await getCachedLocalisationAuditStanding({ score: 70, methodologyVersion: 2 })).toEqual({
      rank: 2,
      total: 4,
      score: 70,
      ahead: 1,
      averageScore: 68,
    });
    expect(
      await getCachedLocalisationAuditStanding({ score: 99, methodologyVersion: 1 }),
    ).toMatchObject({ rank: 1, total: 5, ahead: 0 });
    expect(countsMock).toHaveBeenCalledTimes(1);
  });

  it("never ranks a new audit below the number of audits", async () => {
    countsMock.mockResolvedValue([{ methodologyVersion: 2, score: 80, audits: 3 }]);

    expect(
      await getCachedLocalisationAuditStanding({ score: 10, methodologyVersion: 2 }),
    ).toMatchObject({ rank: 4, total: 4 });
  });

  it("has no standing without scores of the same methodology", async () => {
    countsMock.mockResolvedValue([{ methodologyVersion: 1, score: 80, audits: 3 }]);

    expect(
      await getCachedLocalisationAuditStanding({ score: 80, methodologyVersion: 2 }),
    ).toBeNull();
  });

  it("returns the same leaderboard from the cache as from go-svc", async () => {
    leaderboardMock.mockResolvedValue([
      {
        rank: 1,
        domainKey: "acme.example",
        domainSlug: "acme-example",
        score: 80,
        companyName: "Acme",
        logoUrl: null,
        methodologyVersion: 2,
      },
    ]);

    const fresh = await listCachedLocalisationAuditLeaderboard();
    expect(fresh).toMatchObject([{ rank: 1, domainSlug: "acme-example", companyName: "Acme" }]);
    expect(await listCachedLocalisationAuditLeaderboard()).toEqual(fresh);
    expect(leaderboardMock).toHaveBeenCalledTimes(1);
  });

  it("does not keep a failed read", async () => {
    countsMock.mockRejectedValueOnce(new Error("go-svc is down"));
    countsMock.mockResolvedValue([{ methodologyVersion: 2, score: 80, audits: 1 }]);

    leaderboardMock.mockRejectedValueOnce(new Error("go-svc is down"));
    leaderboardMock.mockResolvedValue([]);

    const input = { score: 80, methodologyVersion: 2 };
    await expect(getCachedLocalisationAuditStanding(input)).rejects.toThrow("go-svc is down");
    expect(await getCachedLocalisationAuditStanding(input)).toMatchObject({ rank: 1, total: 1 });
    await expect(listCachedLocalisationAuditLeaderboard()).rejects.toThrow("go-svc is down");
    expect(await listCachedLocalisationAuditLeaderboard()).toEqual([]);
  });

  it.each([
    [undefined, 300],
    [1, 1],
    ["1", 1],
  ])("with the setting at %j, keeps the scores for %d seconds", async (setting, seconds) => {
    envMock.LOCALISATION_AUDIT_SCORES_CACHE_SECONDS = setting;
    revalidate.length = 0;
    vi.resetModules();
    await import("./cached-scores");
    expect(revalidate).toEqual([seconds, seconds]);
  });
});
