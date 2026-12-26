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
// @vitest-environment happy-dom

import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { IntlProvider } from "react-intl";
import { describe, expect, it, vi } from "vite-plus/test";
import { renderBlogArticle } from "@/lib/blog/markdown-to-html";
import { BlogIndexPage } from "./blog-index-page";
import { BlogPostPage } from "./blog-post-page";

vi.mock("@/components/marketing/marketing-footer", () => ({ MarketingFooter: () => null }));

const posts = Array.from({ length: 10 }, (_, index) => ({
  title: `Story ${index}`,
  slug:
    index === 1
      ? "introducing-iris-ai-localisation-engine-for-multilingual-assets"
      : `story-${index}`,
  date: "2026-11-24",
  excerpt: "An article",
  category: index < 8 ? "Product" : "Engineering",
}));

describe("Blog pages", () => {
  it("shows the feature once and resets the visible count when filtering", async () => {
    const user = userEvent.setup();
    render(
      <IntlProvider locale="en">
        <BlogIndexPage lang="en" posts={posts} />
      </IntlProvider>,
    );
    expect(screen.getByRole("heading", { level: 1 })).toHaveAttribute("data-slot", "title");
    expect(screen.getByText("Showing 7 of 10 articles")).toBeVisible();
    expect(screen.getByText("Story 1").closest("a")).toHaveAttribute(
      "href",
      `/en/blog/${posts[1].slug}`,
    );
    expect(document.querySelector("img")).toHaveAttribute(
      "src",
      `/api/blog/${posts[1].slug}/og-image?lang=en`,
    );
    expect(screen.queryByText("Story 9")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Show more articles" }));
    expect(screen.getByText("Story 9")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Show more articles" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Engineering" }));
    expect(screen.getByText("Showing 2 of 2 articles")).toBeVisible();
    expect(screen.queryByText("Story 1")).toBeNull();
    await user.click(screen.getByRole("button", { name: "All posts" }));
    expect(screen.getByText("Showing 7 of 10 articles")).toBeVisible();
  });

  it("links to unique article sections and copies the article URL", async () => {
    const user = userEvent.setup();
    const { html, headings } = await renderBlogArticle(
      "## **Part** one\n\n### Detail\n\n## Part one",
    );
    render(
      <IntlProvider locale="en">
        <BlogPostPage
          post={posts[0]}
          lang="en"
          headings={headings}
          htmlContent={html}
          relatedPosts={[posts[1]]}
        />
      </IntlProvider>,
    );
    const toc = within(screen.getByRole("navigation", { name: "In this article" }));
    const links = toc.getAllByRole("link");
    expect(links).toHaveLength(2);
    expect(links[0]).toHaveTextContent("Part one");
    expect(links[0].getAttribute("href")).not.toEqual(links[1].getAttribute("href"));
    for (const link of links) {
      expect(document.querySelector(link.getAttribute("href") ?? "")).toHaveTextContent("Part one");
    }
    await user.click(screen.getByRole("button", { name: "Copy link" }));
    expect(await navigator.clipboard.readText()).toBe(window.location.href);
    expect(screen.getByText("Link copied")).toBeVisible();
  });
});
