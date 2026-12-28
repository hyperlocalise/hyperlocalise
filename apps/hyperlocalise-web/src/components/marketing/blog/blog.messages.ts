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
import { defineMessages } from "react-intl";

export const blogMessages = defineMessages({
  indexTitle: {
    defaultMessage: "Blog",
    id: "BNfqWKjFzB",
    description: "Title for the marketing blog index page",
  },
  indexTagline: {
    defaultMessage:
      "Product news, engineering notes and practical guides for teams working across languages.",
    id: "uSLnbzbcQ5",
    description: "Tagline under the blog index page title",
  },
  indexEmptyState: {
    defaultMessage: "No posts yet. Check back soon.",
    id: "joOR4TGsxW",
    description: "Empty state on the blog index when there are no published posts",
  },
  relatedPostsTitle: {
    defaultMessage: "Related articles",
    id: "T4irs19vqc",
    description: "Heading for related blog posts on a blog post page",
  },
  latest: { defaultMessage: "Latest articles", id: "P2QsVyYw1G", description: "Blog · latest" },
  allPosts: { defaultMessage: "All posts", id: "L92oegVhaZ", description: "Blog · allPosts" },
  allArticles: {
    defaultMessage: "All articles",
    id: "CMvtHwPX2R",
    description: "Blog · allArticles",
  },
  read: { defaultMessage: "Read article", id: "iWAhPGRWir", description: "Blog · read" },
  showMore: {
    defaultMessage: "Show more articles",
    id: "DxoPA6inZN",
    description: "Blog · showMore",
  },
  count: {
    defaultMessage:
      "Showing {shown, number} of {total, plural, one {# article} other {# articles}}",
    id: "5TwoHBHunw",
    description: "Blog · count",
  },
  contents: { defaultMessage: "In this article", id: "ZBZw48igrv", description: "Blog · contents" },
  copy: { defaultMessage: "Copy link", id: "C4L9zo96d4", description: "Blog · copy" },
  copied: { defaultMessage: "Link copied", id: "/svLCkk3Mw", description: "Blog · copied" },
  copyError: {
    defaultMessage: "Couldn't copy the link",
    id: "hXWaOrinJD",
    description: "Blog · copyError",
  },
  coverImageAlt: {
    defaultMessage: "Cover image for {title}",
    id: "xaqBXxdnZN",
    description: "Alt text for a blog post cover image",
  },
});

export type BlogMessageKey = keyof typeof blogMessages;
