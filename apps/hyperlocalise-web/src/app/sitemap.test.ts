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
import { PHASE_PRODUCTION_BUILD } from "next/constants";
import { beforeAll, describe, expect, it, vi } from "vite-plus/test";

import { SUPPORTED_APP_LOCALES } from "@/lib/app-i18n/locales";
import { getAllPosts } from "@/lib/blog/blog-post";
import { appLocaleToHreflangTag } from "@/lib/seo/bcp47-locale";
import { SITE_URL } from "@/lib/seo/site-url";

const { listAuditsMock } = vi.hoisted(() => ({
  listAuditsMock: vi.fn(async (): Promise<{ domainSlug: string; completedAt: Date }[]> => []),
}));

vi.mock("@/lib/localisation-audit/store", () => ({
  listCompletedLocalisationAuditSlugs: listAuditsMock,
}));

import sitemap from "./sitemap";

describe("sitemap", () => {
  // Building the sitemap reads every blog post; build it once for the
  // read-only assertions.
  let entries: Awaited<ReturnType<typeof sitemap>>;

  beforeAll(async () => {
    entries = await sitemap();
  });

  it("includes hreflang language alternates for localized marketing URLs", () => {
    const homeEn = entries.find((entry) => entry.url === `${SITE_URL}/en`);

    expect(homeEn?.alternates?.languages).toEqual({
      ...Object.fromEntries(
        SUPPORTED_APP_LOCALES.map((locale) => [
          appLocaleToHreflangTag(locale),
          `${SITE_URL}/${locale}`,
        ]),
      ),
      "x-default": `${SITE_URL}/en`,
    });

    // Blog indexes are listed only for locales whose posts have synced.
    const blogLocales = SUPPORTED_APP_LOCALES.filter((locale) => getAllPosts(locale).length > 0);
    expect(blogLocales).toContain("en");

    for (const locale of blogLocales) {
      const blogIndex = entries.find((entry) => entry.url === `${SITE_URL}/${locale}/blog`);
      const languages = blogIndex?.alternates?.languages as
        | Record<string, string | undefined>
        | undefined;
      expect(languages?.["x-default"]).toBe(`${SITE_URL}/en/blog`);
      expect(languages?.[appLocaleToHreflangTag(locale)]).toBe(`${SITE_URL}/${locale}/blog`);
    }
  });

  it("keeps the non-localized install URL without language alternates", () => {
    const install = entries.find((entry) => entry.url === `${SITE_URL}/install`);

    expect(install).toBeDefined();
    expect(install?.alternates).toBeUndefined();
  });

  it.each(["company", "contact", "startups", "use-cases", "iris", "localisation-audit"])(
    "includes the %s page for each locale",
    (page) => {
      for (const locale of SUPPORTED_APP_LOCALES) {
        const entry = entries.find((item) => item.url === `${SITE_URL}/${locale}/${page}`);
        expect(entry).toBeDefined();
        expect(entry?.alternates?.languages?.["x-default"]).toBe(`${SITE_URL}/en/${page}`);
      }
    },
  );

  it("lists every URL once", () => {
    const urls = entries.map((entry) => entry.url);

    expect(new Set(urls).size).toBe(urls.length);
  });

  it("uses content dates for lastModified instead of the build time", async () => {
    await new Promise((resolve) => setTimeout(resolve, 5));
    const second = await sitemap();

    expect(second.map((entry) => String(entry.lastModified))).toEqual(
      entries.map((entry) => String(entry.lastModified)),
    );

    for (const entry of entries) {
      expect(entry.lastModified).toBeInstanceOf(Date);
      expect(Number.isNaN((entry.lastModified as Date).getTime())).toBe(false);
    }
  });

  it("lists public audits for each locale", async () => {
    const completedAt = new Date("2026-12-01T00:00:00.000Z");
    listAuditsMock.mockResolvedValueOnce([{ domainSlug: "acme-example", completedAt }]);
    const withAudit = await sitemap();

    for (const locale of SUPPORTED_APP_LOCALES) {
      expect(
        withAudit.find(
          (entry) => entry.url === `${SITE_URL}/${locale}/localisation-audit/acme-example`,
        )?.lastModified,
      ).toEqual(completedAt);
    }
  });

  it("builds without the audits when they cannot be read, but fails a later refresh", async () => {
    listAuditsMock.mockRejectedValue(new Error("database is down"));
    try {
      vi.stubEnv("NEXT_PHASE", PHASE_PRODUCTION_BUILD);
      expect(await sitemap()).toHaveLength(entries.length);

      vi.stubEnv("NEXT_PHASE", "phase-production-server");
      await expect(sitemap()).rejects.toThrow("database is down");
    } finally {
      vi.unstubAllEnvs();
      listAuditsMock.mockResolvedValue([]);
    }
  });
});
