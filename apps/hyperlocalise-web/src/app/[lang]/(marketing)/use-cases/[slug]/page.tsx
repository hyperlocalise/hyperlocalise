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
import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";

import {
  getUseCaseFaqItems,
  getUseCaseFaqSectionCopy,
} from "@/components/marketing/use-case/faq/use-case-faq-content";
import type { UseCaseFaqSlug } from "@/components/marketing/use-case/faq/use-case-faq-types";
import { UseCasePage } from "@/components/marketing/use-case/use-case-page";
import {
  RETIRED_USE_CASE_SLUGS,
  useCasePagesBySlug,
  useCaseSlugs,
} from "@/components/marketing/use-case/use-case-page-content";
import { getIntlShape } from "@/lib/app-i18n/intl";
import { getPostBySlug, type PostSummary } from "@/lib/blog/blog-post";
import { DEFAULT_APP_LOCALE, normalizeAppLocale } from "@/lib/app-i18n/locales";
import { JsonLd } from "@/components/seo/json-ld";
import { buildBreadcrumbJsonLd, stripBrandTitleSuffix } from "@/lib/seo/breadcrumb-json-ld";
import {
  marketingOgImageContentType,
  marketingOgImageSize,
} from "@/lib/og/create-marketing-og-image";
import { getLocalizedAlternates, localizedOpenGraph } from "@/lib/seo/localized-alternates";

import { buildUseCaseArticleJsonLd, getUseCaseOgImageUrl } from "./build-use-case-article-json-ld";
import { getUseCaseRouteMetadata } from "./use-case-route-metadata";
import { marketingPrerenderLocales } from "../../prerender-locales";

type UseCaseRouteParams = {
  lang: string;
  slug: string;
};

type UseCaseRouteProps = {
  params: Promise<UseCaseRouteParams>;
};

/** Related posts in the page locale, falling back to English while a translation is missing. */
function getRelatedPosts(slugs: readonly string[] | undefined, locale: string): PostSummary[] {
  return (slugs ?? []).flatMap((postSlug) => {
    const post = getPostBySlug(postSlug, locale) ?? getPostBySlug(postSlug, DEFAULT_APP_LOCALE);
    if (!post || post.preview) {
      return [];
    }
    const { content: _content, ...summary } = post;
    return [summary];
  });
}

export function generateStaticParams() {
  return marketingPrerenderLocales().flatMap((lang) =>
    useCaseSlugs.map((slug) => ({ lang, slug })),
  );
}

export async function generateMetadata({ params }: UseCaseRouteProps): Promise<Metadata> {
  const { lang, slug } = await params;
  const content = useCasePagesBySlug[slug];

  if (!content) {
    return {};
  }

  const locale = normalizeAppLocale(lang) ?? DEFAULT_APP_LOCALE;
  const intl = getIntlShape(locale);
  const metadata = getUseCaseRouteMetadata(slug, intl);

  if (!metadata) {
    return {};
  }

  const { title, description } = metadata;

  return {
    title,
    description,
    keywords: content.keywords,
    alternates: getLocalizedAlternates({ locale, path: `/use-cases/${slug}` }),
    openGraph: localizedOpenGraph(locale, `/use-cases/${slug}`, {
      title,
      description,
      type: "website",
      images: [
        {
          url: getUseCaseOgImageUrl(slug, locale),
          ...marketingOgImageSize,
          type: marketingOgImageContentType,
          alt: "Hyperlocalise",
        },
      ],
    }),
  };
}

export default async function UseCaseRoutePage({ params }: UseCaseRouteProps) {
  const { lang, slug } = await params;
  const content = useCasePagesBySlug[slug];

  const replacementSlug = RETIRED_USE_CASE_SLUGS[slug];
  if (replacementSlug) {
    permanentRedirect(`/${lang}/use-cases/${replacementSlug}`);
  }

  if (!content) {
    notFound();
  }

  const locale = normalizeAppLocale(lang) ?? DEFAULT_APP_LOCALE;
  const faqSlug = slug as UseCaseFaqSlug;
  const faqCopy = getUseCaseFaqSectionCopy(faqSlug, locale);
  const metadata = getUseCaseRouteMetadata(slug, getIntlShape(locale));
  const breadcrumbJsonLd = metadata
    ? buildBreadcrumbJsonLd(locale, [
        { name: stripBrandTitleSuffix(metadata.title), path: `/use-cases/${slug}` },
      ])
    : null;
  const articleJsonLd = metadata
    ? buildUseCaseArticleJsonLd({
        slug,
        locale,
        title: metadata.title,
        description: metadata.description,
        keywords: content.keywords,
      })
    : null;

  return (
    <>
      {articleJsonLd ? <JsonLd data={articleJsonLd} /> : null}
      {breadcrumbJsonLd ? <JsonLd data={breadcrumbJsonLd} /> : null}
      <UseCasePage
        page={content}
        faqItems={getUseCaseFaqItems(faqSlug, locale)}
        faqHeading={faqCopy.heading}
        faqSubheading={faqCopy.subheading}
        relatedPosts={getRelatedPosts(content.relatedPostSlugs, locale)}
        lang={locale}
      />
    </>
  );
}
