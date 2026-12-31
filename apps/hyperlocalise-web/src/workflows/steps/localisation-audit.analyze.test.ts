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

const {
  buildProfileMock,
  blockMock,
  clearCacheMock,
  completeMock,
  creditsMock,
  failMock,
  findAuditMock,
  patchProfileMock,
  progressMock,
  trackMock,
} = vi.hoisted(() => ({
  buildProfileMock: vi.fn(),
  blockMock: vi.fn(),
  clearCacheMock: vi.fn(),
  completeMock: vi.fn(),
  creditsMock: vi.fn(),
  failMock: vi.fn(),
  findAuditMock: vi.fn(),
  patchProfileMock: vi.fn(),
  progressMock: vi.fn(),
  trackMock: vi.fn(),
}));

vi.mock("@/lib/analytics/server", () => ({
  serverAnalytics: { track: trackMock },
}));

vi.mock("@/lib/localisation-audit/company-profile", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/localisation-audit/company-profile")>();
  return {
    ...actual,
    buildLocalisationAuditCompanyProfile: buildProfileMock,
  };
});

vi.mock("@/lib/localisation-audit/credits/runner", () => ({
  runLocalisationAuditCredits: creditsMock,
}));

vi.mock("@/lib/localisation-audit/report-cache-clear", () => ({
  clearLocalisationAuditReportCache: clearCacheMock,
}));

vi.mock("@/lib/localisation-audit/store", () => ({
  blockLocalisationAudit: blockMock,
  completeLocalisationAudit: completeMock,
  failLocalisationAudit: failMock,
  findLocalisationAuditById: findAuditMock,
  listPendingLocalisationAuditLeads: vi.fn(),
  markLocalisationAuditLeadEmailFailed: vi.fn(),
  markLocalisationAuditLeadEmailQueued: vi.fn(),
  markLocalisationAuditProgress: progressMock,
  markLocalisationAuditRunning: vi.fn(),
  patchLocalisationAuditCompanyProfile: patchProfileMock,
  upsertLocalisationAuditLeadForDelivery: vi.fn(),
}));

import { emptyCrawledPage, EMPTY_SITEMAP_SIGNAL } from "@/lib/localisation-audit/types";

import { analyzeLocalisationAuditStep, failLocalisationAuditStep } from "./localisation-audit";

const inferredProfile = {
  name: "Acme",
  logoUrl: "https://acme.example/logo.png",
  productSummary: "Payments for global teams.",
  brandVoice: "calm, precise",
  industry: "Fintech",
  confidence: 80,
};

const pages = [
  emptyCrawledPage({
    url: "https://acme.example/",
    title: "Acme",
    metaDescription: "Payments for global teams.",
    iconHrefs: ["/logo.png"],
  }),
];

describe("analyzeLocalisationAuditStep company profile", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    blockMock.mockResolvedValue({ id: "audit-1", domainSlug: "acme-example", status: "blocked" });
    buildProfileMock.mockResolvedValue(inferredProfile);
    completeMock.mockResolvedValue({ id: "audit-1" });
    creditsMock.mockResolvedValue({
      credits: [],
      findings: [],
      linguisticNotes: [],
      detectedLocales: [],
    });
    findAuditMock.mockResolvedValue({
      id: "audit-1",
      attemptNumber: 2,
      teaser: { score: 64, companyProfile: null },
      report: { score: 64 },
    });
    patchProfileMock.mockResolvedValue({ id: "audit-1" });
    progressMock.mockResolvedValue({ id: "audit-1" });
  });

  it("patches a missing profile before scoring on a re-run", async () => {
    const result = await analyzeLocalisationAuditStep({
      auditId: "audit-1",
      attemptNumber: 2,
      domainKey: "acme.example",
      domainSlug: "acme-example",
      sourceUrl: "https://acme.example/",
      focusLocales: [],
      pages,
      sitemap: EMPTY_SITEMAP_SIGNAL,
    });

    expect(result.ok).toBe(true);
    expect(patchProfileMock).toHaveBeenCalledWith({
      auditId: "audit-1",
      attemptNumber: 2,
      companyProfile: inferredProfile,
    });
    expect(creditsMock).toHaveBeenCalled();
    expect(patchProfileMock.mock.invocationCallOrder[0]).toBeLessThan(
      creditsMock.mock.invocationCallOrder[0]!,
    );
    expect(completeMock.mock.calls[0]?.[0].report.companyProfile).toEqual(inferredProfile);
    expect(completeMock.mock.calls[0]?.[0].teaser.companyProfile).toEqual(inferredProfile);
  });

  it("still patches the preserved report when scoring throws", async () => {
    creditsMock.mockRejectedValue(new Error("luna unavailable"));

    await expect(
      analyzeLocalisationAuditStep({
        auditId: "audit-1",
        attemptNumber: 2,
        domainKey: "acme.example",
        domainSlug: "acme-example",
        sourceUrl: "https://acme.example/",
        focusLocales: [],
        pages,
        sitemap: EMPTY_SITEMAP_SIGNAL,
      }),
    ).rejects.toThrow("luna unavailable");

    expect(patchProfileMock).toHaveBeenCalledWith({
      auditId: "audit-1",
      attemptNumber: 2,
      companyProfile: inferredProfile,
    });
    expect(completeMock).not.toHaveBeenCalled();
  });

  it("keeps a stored logo when the new crawl omits it", async () => {
    findAuditMock.mockResolvedValue({
      id: "audit-1",
      attemptNumber: 2,
      teaser: {
        companyProfile: {
          name: "Acme",
          logoUrl: "https://acme.example/old-logo.png",
          productSummary: null,
          brandVoice: null,
          industry: null,
          confidence: 40,
        },
      },
      report: { score: 64 },
    });
    buildProfileMock.mockResolvedValue({
      name: "Acme Inc",
      logoUrl: null,
      productSummary: "Payments for global teams.",
      brandVoice: "calm, precise",
      industry: "Fintech",
      confidence: 70,
    });

    await analyzeLocalisationAuditStep({
      auditId: "audit-1",
      attemptNumber: 2,
      domainKey: "acme.example",
      domainSlug: "acme-example",
      sourceUrl: "https://acme.example/",
      focusLocales: [],
      pages,
      sitemap: EMPTY_SITEMAP_SIGNAL,
    });

    const merged = {
      name: "Acme Inc",
      logoUrl: "https://acme.example/old-logo.png",
      productSummary: "Payments for global teams.",
      brandVoice: "calm, precise",
      industry: "Fintech",
      confidence: 70,
    };
    expect(patchProfileMock).toHaveBeenCalledWith({
      auditId: "audit-1",
      attemptNumber: 2,
      companyProfile: merged,
    });
    expect(completeMock.mock.calls[0]?.[0].report.companyProfile).toEqual(merged);
  });

  it("does not patch when the stored cover is already complete", async () => {
    findAuditMock.mockResolvedValue({
      id: "audit-1",
      attemptNumber: 2,
      teaser: { companyProfile: inferredProfile },
      report: { companyProfile: inferredProfile },
    });

    await analyzeLocalisationAuditStep({
      auditId: "audit-1",
      attemptNumber: 2,
      domainKey: "acme.example",
      domainSlug: "acme-example",
      sourceUrl: "https://acme.example/",
      focusLocales: [],
      pages,
      sitemap: EMPTY_SITEMAP_SIGNAL,
    });

    expect(patchProfileMock).not.toHaveBeenCalled();
    expect(completeMock.mock.calls[0]?.[0].report.companyProfile).toEqual(inferredProfile);
  });

  it("blocks the audit before profile inference or scoring when the domain blocks the crawl", async () => {
    const result = await analyzeLocalisationAuditStep({
      auditId: "audit-1",
      attemptNumber: 2,
      domainKey: "acme.example",
      domainSlug: "acme-example",
      sourceUrl: "https://acme.example/",
      focusLocales: [],
      pages: [],
      sitemap: EMPTY_SITEMAP_SIGNAL,
      blockedReason: "bot_protection",
    });

    expect(result).toEqual({ ok: false, code: "localisation_audit_blocked" });
    expect(blockMock).toHaveBeenCalledWith({
      auditId: "audit-1",
      attemptNumber: 2,
      errorCode: "crawl_blocked",
      errorMessage: expect.stringContaining("audit browser"),
    });
    expect(buildProfileMock).not.toHaveBeenCalled();
    expect(creditsMock).not.toHaveBeenCalled();
    expect(completeMock).not.toHaveBeenCalled();
  });

  it("fails without scoring when no crawled page returned 2xx", async () => {
    const result = await analyzeLocalisationAuditStep({
      auditId: "audit-1",
      attemptNumber: 2,
      domainKey: "acme.example",
      domainSlug: "acme-example",
      sourceUrl: "https://acme.example/",
      focusLocales: [],
      pages: [
        emptyCrawledPage({ url: "https://acme.example/", status: 500 }),
        emptyCrawledPage({ url: "https://acme.example/pricing", status: 404 }),
      ],
      sitemap: EMPTY_SITEMAP_SIGNAL,
    });

    expect(result).toEqual({ ok: false, code: "crawl_failed" });
    expect(failMock).toHaveBeenCalledWith(
      expect.objectContaining({ auditId: "audit-1", errorCode: "crawl_failed" }),
    );
    expect(creditsMock).not.toHaveBeenCalled();
    expect(completeMock).not.toHaveBeenCalled();
  });

  describe("clears the kept report", () => {
    const run = { auditId: "audit-1", attemptNumber: 2 };
    const analyze = (input: Partial<Parameters<typeof analyzeLocalisationAuditStep>[0]> = {}) =>
      analyzeLocalisationAuditStep({
        ...run,
        domainKey: "acme.example",
        domainSlug: "acme-example",
        sourceUrl: "https://acme.example/",
        focusLocales: [],
        pages,
        sitemap: EMPTY_SITEMAP_SIGNAL,
        ...input,
      });

    beforeEach(() => {
      const row = { id: "audit-1", domainSlug: "acme-example" };
      completeMock.mockResolvedValue(row);
      failMock.mockResolvedValue(row);
    });

    it.each([
      ["completes", completeMock, () => analyze()],
      ["is blocked", blockMock, () => analyze({ pages: [], blockedReason: "bot_protection" })],
      ["loads no page", failMock, () => analyze({ pages: [] })],
      [
        "fails",
        failMock,
        () => failLocalisationAuditStep({ ...run, errorCode: "x", errorMessage: "x" }),
      ],
    ])("after an audit %s", async (_, save, end) => {
      await end();

      expect(clearCacheMock.mock.calls).toEqual([["acme-example"]]);
      expect(save.mock.invocationCallOrder[0]).toBeLessThan(
        clearCacheMock.mock.invocationCallOrder[0]!,
      );
    });

    it("but not for an attempt that a newer one replaced", async () => {
      completeMock.mockResolvedValue(null);
      await analyze();

      expect(clearCacheMock).not.toHaveBeenCalled();
    });
  });
});
