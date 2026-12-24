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
import { Box } from "@/components/ui/layout/box";
import { Title, TypographyP } from "@/components/ui/typography";
import Link from "next/link";
import { useIntl } from "react-intl";

import type { PostSummary } from "@/lib/blog/blog-post";
import { getBlogPostPath } from "@/lib/blog/blog-post-path";

import { BlogPostCover } from "./blog-post-cover";
import { formatBlogPostDate } from "./format-blog-post-date";

export function ArticleMeta({ post }: { post: PostSummary }) {
  const intl = useIntl();
  return (
    <Row
      tagName="p"
      spacing="1.5u"
      spacingY="0"
      alignY="center"
      wrap="wrap"
      constrainChildren={false}
      textTone="subtlest"
    >
      <TypographyP tone="primary" tagName="span" weight="medium">
        {post.category}
      </TypographyP>
      <span aria-hidden>·</span>
      <time dateTime={post.date}>{formatBlogPostDate(intl, post.date)}</time>
    </Row>
  );
}

export function BlogArticles({ posts, lang }: { posts: PostSummary[]; lang: string }) {
  return (
    <div className="grid gap-x-[30px] gap-y-10 sm:grid-cols-2 lg:grid-cols-3 lg:gap-y-14">
      {posts.map((post) => {
        const href = getBlogPostPath(lang, post.slug);
        if (!href) return null;
        return (
          <Link key={post.slug} className="group min-w-0" href={href}>
            <BlogPostCover
              post={post}
              lang={lang}
              alt=""
              sizes="(min-width: 1280px) 380px, (min-width: 1024px) 30vw, (min-width: 640px) 45vw, 100vw"
              className="mb-5 aspect-video w-full rounded-[14px] object-cover"
            />
            <ArticleMeta post={post} />
            <Box paddingTop="1u">
              <Title weight="medium" tagName="h3" typographyRole="marketing-item">
                <span className="transition-colors group-hover:text-primary group-focus-visible:text-primary">
                  {post.title}
                </span>
              </Title>
            </Box>
          </Link>
        );
      })}
    </div>
  );
}
