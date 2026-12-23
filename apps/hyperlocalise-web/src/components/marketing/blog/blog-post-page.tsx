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
import { Row } from "@/components/ui/layout/row";
import {
  TypographyH1,
  TypographyH2,
  TypographyLead,
  TypographyP,
} from "@/components/ui/typography";
import Link from "next/link";
import { useState } from "react";
import { useIntl } from "react-intl";

import markdownStyles from "@/app/[lang]/(marketing)/blog/[slug]/markdown.module.css";
import { MarketingFooter } from "@/components/marketing/marketing-footer";
import { footerColumns } from "@/components/marketing/marketing-page-content";
import type { PostSummary } from "@/lib/blog/blog-post";
import type { BlogHeading } from "@/lib/blog/markdown-to-html";

import { ArticleMeta, BlogArticles } from "./blog-articles";
import { BlogPostCover } from "./blog-post-cover";
import { blogMessages } from "./blog.messages";

type BlogPostPageProps = {
  post: PostSummary;
  lang: string;
  htmlContent: string;
  headings: BlogHeading[];
  relatedPosts: PostSummary[];
};

function CopyArticleLink() {
  const intl = useIntl();
  const [status, setStatus] = useState<"copy" | "copied" | "copyError">("copy");
  async function copy() {
    try {
      await navigator.clipboard.writeText(window.location.href.split("#")[0]);
      setStatus("copied");
    } catch {
      setStatus("copyError");
    }
  }
  return (
    <button
      type="button"
      onClick={copy}
      aria-live="polite"
      className="cursor-pointer text-start font-medium text-primary hover:underline"
    >
      {intl.formatMessage(blogMessages[status])} <span aria-hidden>↗</span>
    </button>
  );
}

export function BlogPostPage({
  post,
  lang,
  htmlContent,
  headings,
  relatedPosts,
}: BlogPostPageProps) {
  const intl = useIntl();
  const indexHref = `/${lang}/blog`;
  return (
    <div className="mx-auto max-w-7xl px-5 text-foreground [overflow-wrap:anywhere] sm:px-8 lg:px-10">
      <article>
        <header className="flex flex-col gap-6 py-10 lg:pt-[62px] lg:pb-[54px]">
          <Row
            spacing="2u"
            alignX="spaceBetween"
            alignY="center"
            wrap="wrap"
            constrainChildren={false}
          >
            <Link className="font-medium text-primary hover:underline" href={indexHref}>
              <span aria-hidden className="inline-block rtl:rotate-180">
                ←
              </span>{" "}
              {intl.formatMessage(blogMessages.allArticles)}
            </Link>
            <ArticleMeta post={post} />
          </Row>
          <TypographyH1
            weight="medium"
            wrapStyle="unset"
            className="max-w-[1100px] text-4xl leading-[1.06] tracking-tighter sm:text-5xl lg:text-[4.125rem]"
          >
            {post.title}
          </TypographyH1>
          <TypographyLead tone="subtlest" className="max-w-[870px] sm:text-[1.4375rem]">
            {post.excerpt}
          </TypographyLead>
        </header>
        <BlogPostCover
          alt=""
          priority
          lang={lang}
          post={post}
          sizes="(min-width: 1280px) 1200px, 96vw"
          className="aspect-video w-full rounded-[14px] object-cover lg:aspect-[1200/492]"
        />
        <div className="mx-auto my-10 grid max-w-[744px] items-start gap-6 lg:my-[78px] lg:max-w-none lg:grid-cols-[minmax(180px,245px)_minmax(0,744px)] lg:gap-x-10 xl:grid-cols-[245px_744px_101px] xl:gap-x-[55px]">
          <aside className="flex flex-col items-start gap-5 lg:sticky lg:top-28 lg:col-start-1 lg:row-start-1 lg:max-h-[calc(100dvh-9rem)] lg:overflow-y-auto xl:contents">
            {headings.length > 0 && (
              <nav
                className="xl:sticky xl:top-28 xl:col-start-1 xl:row-start-1 xl:max-h-[calc(100dvh-9rem)] xl:overflow-y-auto"
                aria-label={intl.formatMessage(blogMessages.contents)}
              >
                <TypographyH2 size="small" className="mb-4 pb-0 tracking-normal">
                  {intl.formatMessage(blogMessages.contents)}
                </TypographyH2>
                <ul className="space-y-3 text-subtle-foreground lg:space-y-4">
                  {headings.map(({ id, title }) => (
                    <li key={id}>
                      <a href={`#${id}`} className="hover:text-primary focus-visible:text-primary">
                        {title}
                      </a>
                    </li>
                  ))}
                </ul>
              </nav>
            )}
            <div className="xl:sticky xl:top-28 xl:col-start-3 xl:row-start-1">
              <CopyArticleLink />
            </div>
          </aside>
          <TypographyP
            tagName="div"
            size="large"
            tone="subtle"
            className={`${markdownStyles.markdown} sm:text-xl sm:leading-8 lg:col-start-2 lg:row-start-1`}
            dangerouslySetInnerHTML={{ __html: htmlContent }}
          />
        </div>
      </article>
      {relatedPosts.length > 0 && (
        <section className="mt-14 border-t pt-12 lg:mt-[100px] lg:pt-[60px]">
          <div className="mb-10 flex flex-wrap items-center justify-between gap-4">
            <TypographyH2
              weight="medium"
              className="pb-0 text-3xl tracking-tighter md:text-[2.625rem]"
            >
              {intl.formatMessage(blogMessages.relatedPostsTitle)}
            </TypographyH2>
            <Link href={indexHref} className="font-medium text-primary hover:underline">
              {intl.formatMessage(blogMessages.allArticles)}{" "}
              <span aria-hidden className="inline-block rtl:rotate-180">
                →
              </span>
            </Link>
          </div>
          <BlogArticles posts={relatedPosts} lang={lang} />
        </section>
      )}
      <div className="mt-14 border-t pt-10">
        <MarketingFooter columns={footerColumns} />
      </div>
    </div>
  );
}
