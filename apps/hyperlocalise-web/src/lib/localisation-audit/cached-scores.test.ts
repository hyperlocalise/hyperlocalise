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

const { cache, countsMock, leaderboardMock } = vi.hoisted(() => ({
  cache: new Map<string, string>(),
  countsMock: vi.fn(),
  leaderboardMock: vi.fn(),
}));

// Like Next.js, keeps results as JSON.
vi.mock("next/cache", () => ({
  unstable_cache: (load: () => Promise<unknown>, keyParts: string[]) => async () => {
    const key = keyParts.join();
    const hit = cache.get(key);
    if (hit !== undefined) return JSON.parse(hit);
    const value = await load();
    cache.set(key, JSON.stringify(value));
    return value;
  },
}));

vi.mock("./store", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./store")>()),
  listLocalisationAuditScoreCounts: countsMock,
  listLocalisationAuditLeaderboard: leaderboardMock,
}));

import {
  getCachedLocalisationAuditStanding,
  listCachedLocalisationAuditRelatedScoreEntries,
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

  it("returns the same related score entries from the cache as from the database", async () => {
    leaderboardMock.mockResolvedValue([
      {
        rank: 1,
        domainKey: "acme.example",
        domainSlug: "acme-example",
        score: 80,
        completedAt: new Date(),
        companyName: "Acme",
        logoUrl: null,
        methodologyVersion: 2,
      },
    ]);

    const fresh = await listCachedLocalisationAuditRelatedScoreEntries();
    expect(fresh).toEqual([
      {
        domainKey: "acme.example",
        domainSlug: "acme-example",
        score: 80,
        companyName: "Acme",
        logoUrl: null,
      },
    ]);
    expect(await listCachedLocalisationAuditRelatedScoreEntries()).toEqual(fresh);
    expect(leaderboardMock).toHaveBeenCalledTimes(1);
  });

  it("does not keep a failed read", async () => {
    countsMock.mockRejectedValueOnce(new Error("database is down"));
    countsMock.mockResolvedValue([{ methodologyVersion: 2, score: 80, audits: 1 }]);

    const input = { score: 80, methodologyVersion: 2 };
    await expect(getCachedLocalisationAuditStanding(input)).rejects.toThrow("database is down");
    expect(await getCachedLocalisationAuditStanding(input)).toMatchObject({ rank: 1, total: 1 });
  });
});
