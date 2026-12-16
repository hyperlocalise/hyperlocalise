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
import { remark } from "remark";
import remarkGfm from "remark-gfm";
import remarkRehype from "remark-rehype";
import rehypeSanitize, { defaultSchema } from "rehype-sanitize";
import rehypeStringify from "rehype-stringify";

import type { AppLocale } from "@/lib/app-i18n/locales";

import { remarkLocalizeMarketingLinks } from "./remark-localize-marketing-links";

const sanitizeSchema = {
  ...defaultSchema,
  tagNames: [...(defaultSchema.tagNames ?? []), "table", "thead", "tbody", "tr", "th", "td"],
};

export type MarkdownToHtmlOptions = {
  locale?: AppLocale;
};

export type BlogHeading = { id: string; title: string };

type HtmlRoot = ReturnType<ReturnType<typeof rehypeSanitize>>;
type HtmlNode = HtmlRoot["children"][number];

function headingText(node: HtmlNode): string {
  if (node.type === "text") return node.value;
  return node.type === "element" ? node.children.map(headingText).join("") : "";
}

export async function renderBlogArticle(markdown: string, options?: MarkdownToHtmlOptions) {
  const processor = remark().use(remarkGfm);

  if (options?.locale) {
    processor.use(remarkLocalizeMarketingLinks(options.locale));
  }

  const headings: BlogHeading[] = [];
  const result = await processor
    .use(remarkRehype)
    .use(rehypeSanitize, sanitizeSchema)
    .use(() => (tree: HtmlRoot) => {
      for (const node of tree.children) {
        if (node.type !== "element" || node.tagName !== "h2") continue;
        const title = headingText(node).trim();
        if (!title) continue;
        const id = `article-section-${headings.length + 1}`;
        node.properties.id = id;
        headings.push({ id, title });
      }
    })
    .use(rehypeStringify)
    .process(markdown);

  return { html: result.toString(), headings };
}

export async function markdownToHtml(markdown: string, options?: MarkdownToHtmlOptions) {
  return (await renderBlogArticle(markdown, options)).html;
}
