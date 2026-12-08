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
import { getIntlShape } from "@/lib/app-i18n/intl";
import { DEFAULT_APP_LOCALE, normalizeAppLocale } from "@/lib/app-i18n/locales";
import { getBlogAuthor } from "@/lib/blog/blog-authors";
import { getPostBySlug } from "@/lib/blog/blog-post";
import { blogPostCoverSize } from "@/lib/blog/blog-post-og-image-path";
import { normalizeBlogPostSlug } from "@/lib/blog/blog-post-path";
import {
  createMarketingOgImage,
  marketingOgImageContentType,
  toMarketingOgHeading,
} from "@/lib/og/create-marketing-og-image";

export async function createBlogPostOgImageResponse(lang: string, slug: string) {
  const safeSlug = normalizeBlogPostSlug(slug);

  if (!safeSlug) {
    return null;
  }

  const safeLang = normalizeAppLocale(lang) ?? DEFAULT_APP_LOCALE;
  const post = getPostBySlug(safeSlug, safeLang);

  if (!post || post.preview) {
    return null;
  }

  const intl = getIntlShape(safeLang);
  const date = new Intl.DateTimeFormat(safeLang, { dateStyle: "medium", timeZone: "UTC" }).format(
    new Date(post.date),
  );
  const author = getBlogAuthor(post.author)?.name;
  const imageResponse = await createMarketingOgImage({
    heading: toMarketingOgHeading(post.title),
    description:
      post.excerpt ||
      intl.formatMessage({
        defaultMessage: "The best agentic localisation platform",
        id: "CYGau9cDQe",
        description: "Open Graph fallback description for unknown pages",
      }),
    size: blogPostCoverSize,
    locale: safeLang,
    motif: "ripples",
    meta: author ? `${date} · ${author}` : date,
  });

  imageResponse.headers.set("Content-Type", marketingOgImageContentType);
  imageResponse.headers.set(
    "Cache-Control",
    "public, max-age=86400, stale-while-revalidate=604800",
  );

  return imageResponse;
}
