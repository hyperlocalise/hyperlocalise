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
import { cn } from "@/lib/primitives/cn";

export const markdownTextStyles = cn(
  "max-w-none px-3 py-2 text-sm text-subtle-foreground focus:outline-none",
  "[&_p]:my-2 [&_p:first-child]:mt-0 [&_p:last-child]:mb-0",
  "[&_h1]:mb-3 [&_h1]:mt-5 [&_h1]:font-heading [&_h1]:text-2xl [&_h1]:font-semibold [&_h1]:leading-tight [&_h1]:text-foreground",
  "[&_h2]:mb-2 [&_h2]:mt-4 [&_h2]:font-heading [&_h2]:text-xl [&_h2]:font-semibold [&_h2]:leading-tight [&_h2]:text-foreground",
  "[&_h3]:mb-2 [&_h3]:mt-3 [&_h3]:font-heading [&_h3]:text-base [&_h3]:font-semibold [&_h3]:leading-snug [&_h3]:text-foreground",
  "[&_ul]:my-2 [&_ul]:list-disc [&_ul]:ps-5",
  "[&_ul.markdown-task-list]:my-2 [&_ul.markdown-task-list]:list-none [&_ul.markdown-task-list]:ps-0",
  "[&_ol]:my-2 [&_ol]:list-decimal [&_ol]:ps-5",
  "[&_li]:my-1 [&_li>p]:my-0",
  // TipTap task items render as <li><label><input></label><div><p>…</p></div></li>.
  "[&_li.markdown-task-item]:!flex [&_li.markdown-task-item]:flex-row [&_li.markdown-task-item]:items-start [&_li.markdown-task-item]:gap-2",
  "[&_li.markdown-task-item>label]:mt-0.5 [&_li.markdown-task-item>label]:inline-flex [&_li.markdown-task-item>label]:shrink-0 [&_li.markdown-task-item>label]:items-center",
  "[&_li.markdown-task-item>div]:min-w-0 [&_li.markdown-task-item>div]:flex-1",
  "[&_li.markdown-task-item>div>p]:my-0",
  "[&_blockquote]:my-3 [&_blockquote]:border-s-2 [&_blockquote]:border-border [&_blockquote]:ps-3 [&_blockquote]:text-subtle-foreground",
  "[&_a]:text-foreground [&_a]:underline [&_a]:decoration-border [&_a]:underline-offset-4 [&_a:hover]:decoration-muted-foreground",
  "[&_a[href^='mention:']]:cursor-pointer [&_a[href^='mention:']]:rounded-md [&_a[href^='mention:']]:bg-muted [&_a[href^='mention:']]:font-medium [&_a[href^='mention:']]:px-1 [&_a[href^='mention:']]:py-0.5 [&_a[href^='mention:']]:no-underline [&_a[href^='mention:']]:decoration-transparent",
  "[&_code]:rounded-sm [&_code]:bg-skeleton [&_code]:px-1 [&_code]:py-0.5 [&_code]:font-mono [&_code]:text-[0.85em]",
  "[&_pre]:my-3 [&_pre]:overflow-x-auto [&_pre]:rounded-md [&_pre]:bg-skeleton [&_pre]:p-3",
  "[&_pre_code]:bg-transparent [&_pre_code]:p-0",
  "[&_.tableWrapper]:my-3 [&_.tableWrapper]:overflow-x-auto",
  "[&_table]:w-full [&_table]:border-collapse",
  "[&_:is(th,td)]:border [&_:is(th,td)]:border-border [&_:is(th,td)]:px-2 [&_:is(th,td)]:py-1 [&_:is(th,td)]:text-start [&_:is(th,td)]:align-top",
  "[&_th]:bg-skeleton [&_th]:font-semibold [&_th]:text-foreground",
  "[&_:is(th,td)>p]:my-0",
  "[&_img]:my-3 [&_img]:h-auto [&_img]:max-w-full [&_img]:rounded-md [&_img]:border [&_img]:border-border",
);

export const minimalMarkdownTextStyles = cn(markdownTextStyles, "px-0 py-1 text-foreground");

/** For images that open at full size: see `image-buttons.ts`. */
export const imageButtonStyles =
  "[&_img]:cursor-zoom-in [&_img]:focus-visible:outline-2 [&_img]:focus-visible:-outline-offset-2 [&_img]:focus-visible:outline-ring";

export const markdownPlaceholderStyles = cn(
  "[&_.tiptap_p.is-editor-empty:first-child::before]:pointer-events-none",
  "[&_.tiptap_p.is-editor-empty:first-child::before]:float-start",
  "[&_.tiptap_p.is-editor-empty:first-child::before]:h-0",
  "[&_.tiptap_p.is-editor-empty:first-child::before]:text-muted-foreground",
  "[&_.tiptap_p.is-editor-empty:first-child::before]:content-[attr(data-placeholder)]",
);
