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
import { z } from "zod";

import type { UxAuditPageEvidence } from "./types";

const EVIDENCE_LIMITS = { maxElements: 140, maxTextChars: 160, maxLinks: 200 };

/**
 * Source of a function that runs in the page. It lists the visible pieces of text with where they
 * are, and the links. Kept as text, because a bundler can add helpers that a page doesn't have.
 */
const EVIDENCE_SOURCE = `(limits) => {
  const width = Math.max(document.documentElement.clientWidth, 1);
  const height = Math.max(1, Math.min(document.documentElement.scrollHeight, limits.captureHeight));
  const clean = (value) => (value || "").replace(/\\s+/g, " ").trim();
  const share = (value) => Math.min(1, Math.max(0, value));
  const selectorOf = (element) => {
    const parts = [];
    let node = element;
    while (node && node.nodeType === 1 && parts.length < 4) {
      if (node.id) { parts.unshift("#" + CSS.escape(node.id)); break; }
      const tag = node.tagName.toLowerCase();
      const same = node.parentElement
        ? [...node.parentElement.children].filter((other) => other.tagName === node.tagName)
        : [];
      parts.unshift(same.length > 1 ? tag + ":nth-of-type(" + (same.indexOf(node) + 1) + ")" : tag);
      node = node.parentElement;
    }
    return parts.join(" > ");
  };
  const ownText = (element) => {
    if (element.matches("input,select,textarea")) {
      const label = element.labels && element.labels[0] ? element.labels[0].innerText : "";
      return clean([label, element.getAttribute("placeholder"), element.getAttribute("aria-label")]
        .filter(Boolean).join(" | "));
    }
    if (element.tagName === "IMG") return clean(element.getAttribute("alt"));
    if (element.matches("a,button")) return clean(element.innerText || element.getAttribute("aria-label"));
    const own = [...element.childNodes].some((node) => node.nodeType === 3 && node.data.trim());
    return own ? clean(element.innerText) : "";
  };
  const elements = [];
  const seen = new Set();
  for (const element of document.body ? document.body.querySelectorAll("*") : []) {
    if (elements.length >= limits.maxElements) break;
    if (element.closest("script,style,noscript,template,svg")) continue;
    if (element.parentElement && element.parentElement.closest("a,button")) continue;
    const text = ownText(element).slice(0, limits.maxTextChars);
    if (!text || seen.has(text)) continue;
    const box = element.getBoundingClientRect();
    const top = box.top + window.scrollY;
    const left = box.left + window.scrollX;
    if (box.width < 2 || box.height < 2 || top >= height || left >= width || left + box.width <= 0) continue;
    const style = getComputedStyle(element);
    if (style.visibility === "hidden" || style.opacity === "0") continue;
    seen.add(text);
    const x = share(left / width);
    const y = share(top / height);
    elements.push({
      id: "e" + elements.length,
      selector: selectorOf(element),
      text,
      region: {
        x, y,
        width: share((left + box.width) / width) - x,
        height: share((top + box.height) / height) - y,
      },
    });
  }
  return {
    title: clean(document.title).slice(0, limits.maxTextChars),
    language: document.documentElement.lang || null,
    elements,
    height,
    links: [...document.querySelectorAll("a[href]")].slice(0, limits.maxLinks)
      .map((link) => ({ url: link.href, text: clean(link.innerText).slice(0, 80) })),
  };
}`;

/** The expression to evaluate in a page. `captureHeight` is the most of the page that is shown. */
export function uxAuditEvidenceExpression(captureHeight: number) {
  return `(${EVIDENCE_SOURCE})(${JSON.stringify({ ...EVIDENCE_LIMITS, captureHeight })})`;
}

const shareSchema = z.number().min(0).max(1);

/** A website's own scripts can change what a page reports, so it is checked. */
export const uxAuditPageReportSchema = z.object({
  title: z.string().max(200),
  language: z.string().max(100).nullable().catch(null),
  elements: z
    .array(
      z.object({
        id: z.string().max(10),
        selector: z.string().max(1000),
        text: z.string().max(200),
        region: z.object({
          x: shareSchema,
          y: shareSchema,
          width: shareSchema,
          height: shareSchema,
        }),
      }),
    )
    .max(EVIDENCE_LIMITS.maxElements),
  height: z.number().int().positive(),
  links: z
    .array(z.object({ url: z.string(), text: z.string() }))
    .max(EVIDENCE_LIMITS.maxLinks)
    .catch([]),
}) satisfies z.ZodType<UxAuditPageEvidence & { height: number }>;
