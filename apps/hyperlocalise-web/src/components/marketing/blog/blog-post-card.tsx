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
import type { PostSummary } from "@/lib/blog/blog-post";
import { getBlogPostPath } from "@/lib/blog/blog-post-path";
import { formatBlogPostDate } from "@/components/marketing/blog/format-blog-post-date";
import { BlogPostCover } from "@/components/marketing/blog/blog-post-cover";
import { Text } from "@/components/ui/typography";
import { Box } from "@/components/ui/layout/box";
import { Rows } from "@/components/ui/layout/rows";
import Link from "next/link";
import { useIntl } from "react-intl";

type BlogPostCardProps = {
  post: PostSummary;
  lang: string;
};

export function BlogPostCard({ post, lang }: BlogPostCardProps) {
  const intl = useIntl();
  const href = getBlogPostPath(lang, post.slug);
  const metaLine = [post.category, formatBlogPostDate(intl, post.date)].join(" · ");

  if (!href) {
    return null;
  }

  return (
    <Link className="group block" href={href}>
      <Rows spacing="2u">
        <Box borderRadius="large" width="full">
          <Box overflow="hidden" borderRadius="large">
            <BlogPostCover
              alt={post.title}
              className="aspect-[16/10] w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
              lang={lang}
              post={post}
            />
          </Box>
        </Box>
        <Rows spacing="1u">
          <h2 className="text-lg font-medium tracking-tight text-foreground transition-colors group-hover:text-foreground">
            {post.title}
          </h2>
          <Text size="small" tone="subtle">
            {metaLine}
          </Text>
        </Rows>
      </Rows>
    </Link>
  );
}
