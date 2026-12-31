import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

const { kept, readMock, revalidateTagMock } = vi.hoisted(() => {
  const kept = new Map<string, { value: string; tags: string[] }>();
  return {
    kept,
    readMock: vi.fn(),
    revalidateTagMock: vi.fn((tag: string, _profile: { expire: number }) => {
      for (const [key, entry] of kept) if (entry.tags.includes(tag)) kept.delete(key);
    }),
  };
});

// Like Next.js, keeps results as JSON and never keeps a failure.
vi.mock("next/cache", () => ({
  revalidateTag: revalidateTagMock,
  unstable_cache:
    (load: () => Promise<unknown>, keyParts: string[], options: { tags: string[] }) => async () => {
      const key = keyParts.join();
      const hit = kept.get(key);
      if (hit) return JSON.parse(hit.value);
      const value = await load();
      kept.set(key, { value: JSON.stringify(value), tags: options.tags });
      return value;
    },
}));
vi.mock("./page-reads", () => ({ readLocalisationAuditForPage: readMock }));

import { getLocalisationAuditForPage } from "./cached-report";
import { clearLocalisationAuditReportCache } from "./report-cache-clear";

function audit(overrides: Record<string, unknown> = {}) {
  return {
    domainSlug: "acme-example",
    status: "succeeded",
    score: 82,
    report: { score: 82, pages: [{ status: 200 }] },
    statusUpdatedAt: "2026-12-01T00:00:00.000Z",
    lastAttemptAt: null,
    completedAt: "2026-12-01T00:00:00.000Z",
    createdAt: "2026-11-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
    ...overrides,
  };
}

describe("kept localisation audit reports", () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date("2026-12-10T10:00:00Z") });
    kept.clear();
    readMock.mockReset();
    revalidateTagMock.mockClear();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("reads a finished report once and gives its times as dates", async () => {
    readMock.mockResolvedValue(audit());

    const first = await getLocalisationAuditForPage("acme-example");
    expect(first).toMatchObject({
      score: 82,
      completedAt: new Date("2026-12-01T00:00:00.000Z"),
      lastAttemptAt: null,
    });
    expect(await getLocalisationAuditForPage("acme-example")).toEqual(first);
    expect(readMock).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["running", audit({ status: "running" })],
    ["blocked", audit({ status: "blocked", report: null })],
    ["succeeded without a report", audit({ report: null })],
    ["missing", null],
  ])("reads an audit that is %s on every visit", async (_, value) => {
    readMock.mockResolvedValue(value);

    await getLocalisationAuditForPage("acme-example");
    expect((await getLocalisationAuditForPage("acme-example"))?.status).toBe(value?.status);
    expect(readMock).toHaveBeenCalledTimes(2);
    expect(kept.size).toBe(0);
  });

  it("does not keep a failed read", async () => {
    readMock.mockRejectedValueOnce(new Error("go-svc is down"));
    readMock.mockResolvedValue(audit());

    await expect(getLocalisationAuditForPage("acme-example")).rejects.toThrow("go-svc is down");
    expect(await getLocalisationAuditForPage("acme-example")).toMatchObject({ score: 82 });
  });

  it("clears one audit without touching the others", async () => {
    readMock.mockImplementation(async (domainSlug: string) => audit({ domainSlug }));
    await getLocalisationAuditForPage("acme-example");
    await getLocalisationAuditForPage("other-example");

    clearLocalisationAuditReportCache("acme-example");
    readMock.mockClear();
    await getLocalisationAuditForPage("other-example");
    expect(readMock).not.toHaveBeenCalled();
    await getLocalisationAuditForPage("acme-example");
    expect(readMock).toHaveBeenCalledTimes(1);
    expect(revalidateTagMock).toHaveBeenCalledWith(expect.any(String), { expire: 0 });
  });

  it("uses a tag that Next.js accepts for the longest domain", () => {
    clearLocalisationAuditReportCache("a".repeat(260));
    expect(revalidateTagMock.mock.calls[0]![0].length).toBeLessThanOrEqual(256);
  });

  it("does not fail when the cache cannot be cleared", () => {
    revalidateTagMock.mockImplementationOnce(() => {
      throw new Error("no cache here");
    });
    expect(() => clearLocalisationAuditReportCache("acme-example")).not.toThrow();
  });

  it("forgets a removed audit the next day", async () => {
    readMock.mockResolvedValueOnce(audit());
    await getLocalisationAuditForPage("acme-example");

    readMock.mockResolvedValue(null);
    vi.setSystemTime(new Date("2026-12-11T00:00:01Z"));
    expect(await getLocalisationAuditForPage("acme-example")).toBeNull();
  });
});
