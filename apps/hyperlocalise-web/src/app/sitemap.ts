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
import { MetadataRoute } from "next";
import { PHASE_PRODUCTION_BUILD } from "next/constants";

import { alternativeSlugs } from "@/components/marketing/alternatives/alternative-content";
import { compareSlugs } from "@/components/marketing/compare/compare-page-content";
import { productSlugs } from "@/components/marketing/product/product-page-content";
import { integrationSlugs } from "@/components/marketing/integrations/integrations-page-content";
import { useCaseSlugs } from "@/components/marketing/use-case/use-case-page-content";
import { SUPPORTED_APP_LOCALES, type AppLocale } from "@/lib/app-i18n/locales";
import { getAllPosts, getBlogPostLastModified, getPostBySlug } from "@/lib/blog/blog-post";
import { getBlogPostPath } from "@/lib/blog/blog-post-path";
import { readLocalisationAuditSitemap } from "@/lib/localisation-audit/page-reads";
import {
  getLocalizedAbsoluteUrl,
  getSitemapLanguageAlternates,
} from "@/lib/seo/localized-alternates";
import {
  getMarketingPageLastModified,
  getMarketingSectionLastModified,
  type MarketingPagePath,
} from "@/lib/seo/marketing-last-modified";
import { SITE_URL } from "@/lib/seo/site-url";

/** New audits reach the sitemap within an hour or two, not only with the next deployment. */
export const revalidate = 3600;

function localizedSitemapEntry({
  locale,
  path,
  lastModified,
  changeFrequency,
  priority,
  locales = SUPPORTED_APP_LOCALES,
}: {
  locale: AppLocale;
  path: string;
  lastModified: Date;
  changeFrequency: NonNullable<MetadataRoute.Sitemap[number]["changeFrequency"]>;
  priority: number;
  locales?: readonly AppLocale[];
}): MetadataRoute.Sitemap[number] {
  return {
    url: getLocalizedAbsoluteUrl(locale, path),
    lastModified,
    changeFrequency,
    priority,
    alternates: {
      languages: getSitemapLanguageAlternates(path, locales),
    },
  };
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const localizedStaticPaths: {
    path: MarketingPagePath;
    changeFrequency: NonNullable<MetadataRoute.Sitemap[number]["changeFrequency"]>;
    priority: number;
  }[] = [
    { path: "/", changeFrequency: "weekly", priority: 1 },
    { path: "/pricing", changeFrequency: "weekly", priority: 0.9 },
    { path: "/company", changeFrequency: "monthly", priority: 0.8 },
    { path: "/contact", changeFrequency: "monthly", priority: 0.6 },
    { path: "/support", changeFrequency: "monthly", priority: 0.6 },
    { path: "/startups", changeFrequency: "monthly", priority: 0.8 },
    { path: "/iris", changeFrequency: "weekly", priority: 0.85 },
    { path: "/localisation-audit", changeFrequency: "weekly", priority: 0.85 },
    { path: "/use-cases", changeFrequency: "monthly", priority: 0.8 },
    { path: "/integrations", changeFrequency: "monthly", priority: 0.8 },
    { path: "/compare", changeFrequency: "monthly", priority: 0.8 },
    { path: "/alternatives", changeFrequency: "monthly", priority: 0.8 },
    { path: "/terms", changeFrequency: "monthly", priority: 0.5 },
    { path: "/privacy", changeFrequency: "monthly", priority: 0.5 },
  ];

  const localizedStaticEntries: MetadataRoute.Sitemap = SUPPORTED_APP_LOCALES.flatMap((locale) =>
    localizedStaticPaths.map(({ path, changeFrequency, priority }) =>
      localizedSitemapEntry({
        locale,
        path,
        lastModified: getMarketingPageLastModified(path),
        changeFrequency,
        priority,
      }),
    ),
  );

  const productEntries: MetadataRoute.Sitemap = SUPPORTED_APP_LOCALES.flatMap((locale) =>
    productSlugs.map((slug) =>
      localizedSitemapEntry({
        locale,
        path: `/product/${slug}`,
        lastModified: getMarketingSectionLastModified("product", slug),
        changeFrequency: "monthly",
        priority: 0.8,
      }),
    ),
  );

  const useCaseEntries: MetadataRoute.Sitemap = SUPPORTED_APP_LOCALES.flatMap((locale) =>
    useCaseSlugs.map((slug) =>
      localizedSitemapEntry({
        locale,
        path: `/use-cases/${slug}`,
        lastModified: getMarketingSectionLastModified("useCase", slug),
        changeFrequency: "monthly",
        priority: 0.8,
      }),
    ),
  );

  const integrationEntries: MetadataRoute.Sitemap = SUPPORTED_APP_LOCALES.flatMap((locale) =>
    integrationSlugs.map((slug) =>
      localizedSitemapEntry({
        locale,
        path: `/integrations/${slug}`,
        lastModified: getMarketingSectionLastModified("integration", slug),
        changeFrequency: "monthly",
        priority: 0.75,
      }),
    ),
  );

  const compareEntries: MetadataRoute.Sitemap = SUPPORTED_APP_LOCALES.flatMap((locale) =>
    compareSlugs.map((slug) =>
      localizedSitemapEntry({
        locale,
        path: `/compare/${slug}`,
        lastModified: getMarketingSectionLastModified("compare", slug),
        changeFrequency: "monthly",
        priority: 0.8,
      }),
    ),
  );

  const alternativeEntries: MetadataRoute.Sitemap = SUPPORTED_APP_LOCALES.flatMap((locale) =>
    alternativeSlugs.map((slug) =>
      localizedSitemapEntry({
        locale,
        path: `/alternatives/${slug}`,
        lastModified: getMarketingSectionLastModified("alternative", slug),
        changeFrequency: "monthly",
        priority: 0.85,
      }),
    ),
  );

  const blogIndexEntries: MetadataRoute.Sitemap = SUPPORTED_APP_LOCALES.flatMap((locale) => {
    const newestPost = getAllPosts(locale)
      .map((post) => getBlogPostLastModified(post))
      .filter((date): date is Date => date != null)
      .sort((a, b) => b.getTime() - a.getTime())[0];

    if (!newestPost) {
      return [];
    }

    return [
      localizedSitemapEntry({
        locale,
        path: "/blog",
        lastModified: newestPost,
        changeFrequency: "weekly",
        priority: 0.7,
      }),
    ];
  });

  const blogPostEntries: MetadataRoute.Sitemap = SUPPORTED_APP_LOCALES.flatMap((locale) =>
    getAllPosts(locale).flatMap((post) => {
      const postPath = getBlogPostPath(locale, post.slug);
      if (!postPath) {
        return [];
      }

      const lastModified = getBlogPostLastModified(post);
      if (!lastModified) {
        return [];
      }

      const availableLocales = SUPPORTED_APP_LOCALES.filter(
        (candidateLocale) => getPostBySlug(post.slug, candidateLocale) != null,
      );

      return [
        localizedSitemapEntry({
          locale,
          path: `/blog/${post.slug}`,
          lastModified,
          changeFrequency: "monthly",
          priority: 0.7,
          locales: availableLocales,
        }),
      ];
    }),
  );

  let auditEntries: MetadataRoute.Sitemap = [];
  try {
    const audits = await readLocalisationAuditSitemap();
    auditEntries = SUPPORTED_APP_LOCALES.flatMap((locale) =>
      audits.map((audit) =>
        localizedSitemapEntry({
          locale,
          path: `/localisation-audit/${audit.domainSlug}`,
          lastModified: new Date(audit.completedAt),
          changeFrequency: "monthly",
          priority: 0.6,
        }),
      ),
    );
  } catch (error) {
    // A build goes on without the audits, and the next refresh adds them. A failed refresh must
    // throw, because Next.js then keeps the last good sitemap.
    if (process.env.NEXT_PHASE !== PHASE_PRODUCTION_BUILD) throw error;
  }

  return [
    ...localizedStaticEntries,
    {
      url: `${SITE_URL}/install`,
      lastModified: getMarketingPageLastModified("/install"),
      changeFrequency: "weekly",
      priority: 0.8,
    },
    ...productEntries,
    ...useCaseEntries,
    ...integrationEntries,
    ...compareEntries,
    ...alternativeEntries,
    ...blogIndexEntries,
    ...blogPostEntries,
    ...auditEntries,
  ];
}
