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
import { BlogPostCard } from "@/components/marketing/blog/blog-post-card";
import { Grid } from "@/components/ui/layout/grid";

type BlogPostGridProps = {
  posts: PostSummary[];
  lang: string;
  columns?: 2 | 4;
};

export function BlogPostGrid({ posts, lang, columns = 2 }: BlogPostGridProps) {
  return (
    <Grid columns={columns === 2 ? { base: 1, medium: 2 } : { base: 1, large: 4 }} spacing="4u">
      {posts.map((post) => (
        <BlogPostCard key={post.slug} lang={lang} post={post} />
      ))}
    </Grid>
  );
}
