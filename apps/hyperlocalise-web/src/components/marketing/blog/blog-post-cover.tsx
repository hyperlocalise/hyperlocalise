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
import { getBlogPostCoverUrl } from "@/lib/blog/get-blog-post-cover-url";
import Image from "next/image";
import { ViewTransition } from "react";

type BlogPostCoverProps = {
  post: PostSummary;
  lang: string;
  alt: string;
  className?: string;
  priority?: boolean;
  sizes?: string;
};

/** The picture of a post. From a card it grows into the one on the page of the post. */
export function BlogPostCover({ post, lang, alt, className, priority, sizes }: BlogPostCoverProps) {
  const src = getBlogPostCoverUrl(post, lang);
  const isDynamicCover = !post.coverImage || /^https?:\/\//.test(post.coverImage);

  return (
    <ViewTransition name={`blog-cover-${post.slug}`} default="none" share="blog-cover">
      <Image
        alt={alt}
        className={className}
        height={630}
        preload={priority}
        sizes={sizes}
        src={src}
        unoptimized={isDynamicCover}
        width={1200}
      />
    </ViewTransition>
  );
}
