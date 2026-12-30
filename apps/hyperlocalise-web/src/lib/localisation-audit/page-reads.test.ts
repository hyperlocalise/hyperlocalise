import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

const { envMock, fetchMock, findMock, slugsMock } = vi.hoisted(() => ({
  envMock: {
    LOCALISATION_AUDIT_GO_SVC_READS_ENABLED: true,
    NEXT_PUBLIC_API_BASE_URL: "https://go-svc.example",
    WORKOS_COOKIE_PASSWORD: "a".repeat(32),
  },
  fetchMock: vi.fn(),
  findMock: vi.fn(),
  slugsMock: vi.fn(),
}));

vi.mock("@/lib/env", () => ({ env: envMock }));
vi.mock("./store", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./store")>()),
  findLocalisationAuditBySlug: findMock,
  listCompletedLocalisationAuditSlugs: slugsMock,
}));

import {
  readLocalisationAuditForPage,
  readLocalisationAuditLeaderboard,
  readLocalisationAuditSitemap,
} from "./page-reads";

const report = { score: 82, pages: [{ status: 200 }] };
const record = {
  id: "audit-1",
  domainKey: "acme.example",
  domainSlug: "acme-example",
  sourceUrl: "https://acme.example/",
  status: "succeeded",
  attemptNumber: 1,
  progressStage: "completed",
  progressSnapshot: null,
  score: 82,
  teaser: { score: 82 },
  report,
  errorCode: null,
  errorMessage: null,
  statusUpdatedAt: "2026-12-01T00:00:00.000Z",
  lastAttemptAt: null,
  completedAt: "2026-12-01T00:00:00.000Z",
  createdAt: "2026-11-01T00:00:00.000Z",
  updatedAt: "2026-12-01T00:00:00.000Z",
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal("fetch", fetchMock);
  envMock.LOCALISATION_AUDIT_GO_SVC_READS_ENABLED = true;
});

describe("reads from go-svc", () => {
  it("asks for the audit with the service token", async () => {
    fetchMock.mockResolvedValue(Response.json({ audit: record }));

    expect(await readLocalisationAuditForPage("acme-example")).toEqual(record);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("https://go-svc.example/internal/localisation-audits/by-slug/acme-example");
    expect(new Headers(init.headers).get("X-Go-Svc-Research-Token")).toBeTruthy();
    expect(findMock).not.toHaveBeenCalled();
  });

  it("has no audit for a slug go-svc does not know", async () => {
    fetchMock.mockResolvedValue(
      Response.json({ error: "localisation_audit_not_found" }, { status: 404 }),
    );

    expect(await readLocalisationAuditForPage("acme-example")).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("fails on a 404 that is not about the audit", async () => {
    fetchMock.mockResolvedValue(new Response("404 page not found", { status: 404 }));

    await expect(readLocalisationAuditForPage("acme-example")).rejects.toMatchObject({
      status: 404,
    });
  });

  it.each([
    ["does not answer in time", () => Promise.reject(new DOMException("slow", "TimeoutError"))],
    ["is restarting", async () => new Response("", { status: 503 })],
  ])("tries once more when go-svc %s", async (_, failure) => {
    fetchMock.mockImplementationOnce(failure);
    fetchMock.mockResolvedValue(Response.json({ audit: record }));

    expect(await readLocalisationAuditForPage("acme-example")).toEqual(record);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("gives up after the second failure", async () => {
    fetchMock.mockImplementation(async () => new Response("", { status: 503 }));

    await expect(readLocalisationAuditForPage("acme-example")).rejects.toMatchObject({
      status: 503,
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("ranks the leaderboard and drops unsafe logos", async () => {
    const entry = { domainKey: "a.example", domainSlug: "a", score: 90, methodologyVersion: 2 };
    fetchMock.mockResolvedValue(
      Response.json({
        entries: [
          { ...entry, companyName: " Acme ", logoUrl: "https://a.example/logo.png" },
          { ...entry, companyName: " ", logoUrl: "javascript:alert(1)" },
        ],
      }),
    );

    expect(await readLocalisationAuditLeaderboard()).toEqual([
      { ...entry, rank: 1, companyName: "Acme", logoUrl: "https://a.example/logo.png" },
      { ...entry, rank: 2, companyName: null, logoUrl: null },
    ]);
  });
});

describe("reads from the database", () => {
  beforeEach(() => {
    envMock.LOCALISATION_AUDIT_GO_SVC_READS_ENABLED = false;
  });

  it("gives the same record as go-svc, without the workspace that claimed the audit", async () => {
    findMock.mockResolvedValue({
      ...record,
      statusUpdatedAt: new Date(record.statusUpdatedAt),
      completedAt: new Date(record.completedAt),
      createdAt: new Date(record.createdAt),
      updatedAt: new Date(record.updatedAt),
      organizationId: "org-1",
      linkedDomainId: "domain-1",
      workflowRunId: "run-1",
    });

    expect(await readLocalisationAuditForPage("acme-example")).toEqual(record);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("gives the sitemap dates as text", async () => {
    slugsMock.mockResolvedValue([
      { domainSlug: "acme-example", completedAt: new Date(record.completedAt) },
    ]);

    expect(await readLocalisationAuditSitemap()).toEqual([
      { domainSlug: "acme-example", completedAt: record.completedAt },
    ]);
  });
});
