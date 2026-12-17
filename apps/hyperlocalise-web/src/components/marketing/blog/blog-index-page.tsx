"use client";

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
import {
  TypographyH1,
  TypographyH2,
  TypographyLead,
  TypographyMuted,
  TypographyP,
} from "@/components/ui/typography";
import Link from "next/link";
import { useState } from "react";
import { useIntl } from "react-intl";

import { MarketingFooter } from "@/components/marketing/marketing-footer";
import { footerColumns } from "@/components/marketing/marketing-page-content";
import { Button } from "@/components/ui/button";
import type { PostSummary } from "@/lib/blog/blog-post";
import { getBlogPostPath } from "@/lib/blog/blog-post-path";

import { ArticleMeta, BlogArticles } from "./blog-articles";
import { BlogPostCover } from "./blog-post-cover";
import { blogMessages } from "./blog.messages";

const PAGE_SIZE = 6;
const IRIS_LAUNCH = "introducing-iris-ai-localisation-engine-for-multilingual-assets";
type BlogIndexPageProps = { posts: PostSummary[]; lang: string };

function FeaturedArticle({ post, lang }: { post: PostSummary; lang: string }) {
  const intl = useIntl();
  const href = getBlogPostPath(lang, post.slug);
  if (!href) return null;
  return (
    <Link
      href={href}
      className="group grid items-center gap-7 lg:grid-cols-[650fr_490fr] lg:gap-[5%]"
    >
      <BlogPostCover
        post={post}
        lang={lang}
        alt=""
        priority
        sizes="(min-width: 1280px) 650px, (min-width: 1024px) 51vw, 100vw"
        className="aspect-[650/408] w-full rounded-[14px] object-cover"
      />
      <div className="flex min-w-0 flex-col gap-4 lg:gap-6">
        <ArticleMeta post={post} />
        <TypographyH2
          weight="medium"
          className="pb-0 text-3xl leading-[1.07] tracking-tighter md:text-[2.875rem]"
        >
          {post.title}
        </TypographyH2>
        <TypographyP size="large" tone="subtlest" className="max-w-[460px]">
          {post.excerpt}
        </TypographyP>
        <TypographyP
          tagName="span"
          weight="medium"
          size="large"
          className="text-primary group-hover:underline"
        >
          {intl.formatMessage(blogMessages.read)}{" "}
          <span aria-hidden className="inline-block rtl:rotate-180">
            →
          </span>
        </TypographyP>
      </div>
    </Link>
  );
}

function ArticleBrowser({ posts, lang }: BlogIndexPageProps) {
  const intl = useIntl();
  const [category, setCategory] = useState<string | null>(null);
  const [limit, setLimit] = useState(PAGE_SIZE);
  // Prefer the launch story among same-day posts, but let newer posts take its place.
  const featured =
    posts.find((post) => post.date === posts[0]?.date && post.slug === IRIS_LAUNCH) ?? posts[0];
  if (!featured)
    return (
      <TypographyMuted size="medium">
        {intl.formatMessage(blogMessages.indexEmptyState)}
      </TypographyMuted>
    );
  const categories = Array.from(new Set(posts.map((post) => post.category)));
  const matches = category === null ? posts : posts.filter((post) => post.category === category);
  const lead = category === null ? featured : matches[0];
  const remaining = matches.filter((post) => post !== lead);
  const shown = remaining.slice(0, limit);
  return (
    <>
      {lead && <FeaturedArticle post={lead} lang={lang} />}
      {posts.length > 1 && (
        <section className="mt-14 lg:mt-[90px]">
          <div className="mb-10 flex flex-wrap items-center justify-between gap-4 border-b pb-6">
            <TypographyH2
              weight="medium"
              className="pb-0 text-3xl tracking-tighter md:text-[2.5625rem]"
            >
              {intl.formatMessage(blogMessages.latest)}
            </TypographyH2>
            <div className="flex flex-wrap gap-x-6 gap-y-1 lg:gap-x-[30px]">
              {[null, ...categories].map((item) => (
                <button
                  key={item ?? "all"}
                  type="button"
                  aria-pressed={category === item}
                  className="cursor-pointer py-2 text-[1.0625rem] font-medium text-subtle-foreground hover:text-foreground aria-pressed:text-primary"
                  onClick={() => {
                    setCategory(item);
                    setLimit(PAGE_SIZE);
                  }}
                >
                  {item ?? intl.formatMessage(blogMessages.allPosts)}
                </button>
              ))}
            </div>
          </div>
          <BlogArticles lang={lang} posts={shown} />
          <div className="mt-10 flex flex-wrap items-center justify-between gap-4 border-t pt-7 lg:mt-14">
            <TypographyMuted size="medium" tone="subtlest" aria-live="polite">
              {intl.formatMessage(blogMessages.count, {
                shown: shown.length + 1,
                total: matches.length,
              })}
            </TypographyMuted>
            {shown.length < remaining.length && (
              <Button
                size="lg"
                variant="outline"
                onClick={() => setLimit((value) => value + PAGE_SIZE)}
              >
                {intl.formatMessage(blogMessages.showMore)} <span aria-hidden>↓</span>
              </Button>
            )}
          </div>
        </section>
      )}
    </>
  );
}

export function BlogIndexPage({ posts, lang }: BlogIndexPageProps) {
  const intl = useIntl();
  return (
    <div
      className="mx-auto min-h-screen max-w-7xl px-5 text-foreground [overflow-wrap:anywhere] sm:px-8 lg:px-10"
      data-testid="page-blog"
    >
      <header className="flex flex-col gap-5 py-10 lg:flex-row lg:items-center lg:justify-between lg:pt-[76px] lg:pb-[54px]">
        <TypographyH1
          weight="medium"
          wrapStyle="unset"
          className="text-6xl leading-[1.04] tracking-tighter lg:text-[5.375rem]"
        >
          {intl.formatMessage(blogMessages.indexTitle)}
        </TypographyH1>
        <TypographyLead tone="subtlest" className="max-w-[475px] lg:text-[1.3125rem]">
          {intl.formatMessage(blogMessages.indexTagline)}
        </TypographyLead>
      </header>
      <ArticleBrowser key={lang} posts={posts} lang={lang} />
      <div className="mt-14 border-t pt-10">
        <MarketingFooter columns={footerColumns} />
      </div>
    </div>
  );
}
