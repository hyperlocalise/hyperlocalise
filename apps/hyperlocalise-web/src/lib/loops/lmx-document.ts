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
import type { Theme, ThemeStyles } from "loops";

import { unescapeHtml } from "@/lib/projects/files/html-copy-source";

import { hasTranslatableText, lmxImageAlt, readLmxTokens } from "./lmx-text";

/** Marks each text of the email in the document: subject, previewText, segment-N and alt-N. */
export const LOOPS_FIELD_ATTR = "data-hl-loops-field";

export type LoopsTextBlockKind =
  | "h1"
  | "h2"
  | "h3"
  | "paragraph"
  | "quote"
  | "code"
  | "button"
  | "listItem";

type LoopsTextBlock = {
  kind: "text";
  block: LoopsTextBlockKind;
  text: string;
  href?: string;
  ordered?: boolean;
};

export type LoopsContentBlock =
  | LoopsTextBlock
  | { kind: "image"; src: string; alt: string; translatable: boolean }
  | { kind: "divider" }
  | { kind: "component"; componentId?: string };

const TEXT_BLOCK_TAGS: Record<string, LoopsTextBlockKind> = {
  H1: "h1",
  H2: "h2",
  H3: "h3",
  PARAGRAPH: "paragraph",
  QUOTE: "quote",
  CODE: "code",
  BUTTON: "button",
  LISTITEM: "listItem",
};

function parseTagAttributes(source: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const re = /([\w-]+)\s*=\s*("[^"]*"|'[^']*')/g;
  let match = re.exec(source);
  while (match) {
    const raw = match[2] ?? "";
    attrs[match[1] ?? ""] = raw.slice(1, -1);
    match = re.exec(source);
  }
  return attrs;
}

type StackEntry = { tag: string; attrs: Record<string, string> };

function blockContext(stack: readonly StackEntry[]): {
  block: LoopsTextBlockKind;
  href?: string;
  ordered?: boolean;
} {
  let found: { block: LoopsTextBlockKind; href?: string } | null = null;
  let ordered: boolean | undefined;
  for (let index = stack.length - 1; index >= 0; index -= 1) {
    const entry = stack[index];
    if (!entry) {
      continue;
    }
    const upper = entry.tag;
    if (upper === "ORDEREDLIST" || upper === "NUMBEREDLIST") {
      ordered = true;
    } else if (upper === "UNORDEREDLIST" || upper === "BULLETEDLIST") {
      ordered = false;
    }
    if (!found) {
      const block = TEXT_BLOCK_TAGS[upper];
      if (block) {
        found = {
          block,
          ...(block === "button" && (entry.attrs.href || entry.attrs.url)
            ? { href: entry.attrs.href || entry.attrs.url }
            : {}),
        };
      }
    }
  }
  if (!found) {
    return { block: "paragraph", ordered };
  }
  return { block: found.block, href: found.href, ordered };
}

/**
 * Split LMX into ordered content blocks. The text blocks are the same runs, in the same order, as
 * those of `readLmxTexts`.
 */
export function extractLoopsContentBlocks(lmx: string): LoopsContentBlock[] {
  const blocks: LoopsContentBlock[] = [];
  const stack: StackEntry[] = [];
  for (const token of readLmxTokens(lmx)) {
    if (token.kind === "comment") {
      continue;
    }
    if (token.kind === "text") {
      if (hasTranslatableText(token.raw)) {
        const context = blockContext(stack);
        blocks.push({
          kind: "text",
          block: context.block,
          text: unescapeHtml(token.raw).trim(),
          ...(context.href ? { href: context.href } : {}),
          ...(context.block === "listItem" ? { ordered: context.ordered ?? false } : {}),
        });
      }
      continue;
    }
    const { tag, attributes } = token;
    if (token.closes) {
      const opened = stack.findLastIndex((entry) => entry.tag === tag);
      if (opened >= 0) {
        stack.length = opened;
      }
    } else if (tag === "IMAGE") {
      const { src, alt } = parseTagAttributes(attributes);
      const translatable = lmxImageAlt(token) !== undefined;
      blocks.push({
        kind: "image",
        src: unescapeHtml(src ?? ""),
        alt: unescapeHtml(alt ?? ""),
        translatable,
      });
    } else if (tag === "DIVIDER") {
      blocks.push({ kind: "divider" });
    } else if (tag === "COMPONENT") {
      blocks.push({ kind: "component", componentId: parseTagAttributes(attributes).componentId });
    } else if (!token.empty && tag !== "STYLE") {
      stack.push({ tag, attrs: parseTagAttributes(attributes) });
    }
  }
  return blocks;
}

const NUMERIC_STYLE_KEYS = new Set([
  "backgroundXPadding",
  "backgroundYPadding",
  "bodyXPadding",
  "bodyYPadding",
  "borderWidth",
  "borderRadius",
  "buttonBodyXPadding",
  "buttonBodyYPadding",
  "buttonBorderWidth",
  "buttonBorderRadius",
  "buttonTextFontSize",
  "dividerBorderWidth",
  "textBaseFontSize",
  "textBaseLineHeight",
  "textBaseLetterSpacing",
  "heading1FontSize",
  "heading1LineHeight",
  "heading1LetterSpacing",
  "heading2FontSize",
  "heading2LineHeight",
  "heading2LetterSpacing",
  "heading3FontSize",
  "heading3LineHeight",
  "heading3LetterSpacing",
]);

export type LoopsStyleAttrs = {
  themeId?: string;
  overrides: ThemeStyles;
};

/** Read the top-level `<Style>` tag: theme preset plus inline overrides. */
export function parseLoopsStyleTag(lmx: string): LoopsStyleAttrs {
  const match = /<Style\b([^<>]*)\/?>/i.exec(lmx);
  const overrides: ThemeStyles = {};
  if (!match) {
    return { overrides };
  }
  const attrs = parseTagAttributes(match[1] ?? "");
  let themeId: string | undefined;
  for (const [key, value] of Object.entries(attrs)) {
    if (key.toLowerCase() === "themeid") {
      themeId = value || undefined;
      continue;
    }
    if (NUMERIC_STYLE_KEYS.has(key) && value.trim() !== "" && !Number.isNaN(Number(value))) {
      (overrides as Record<string, unknown>)[key] = Number(value);
    } else {
      (overrides as Record<string, unknown>)[key] = value;
    }
  }
  return { themeId, overrides };
}

/**
 * Merge theme preset styles with `<Style>` overrides. Falls back to the
 * default theme, then to no styles when the theme cannot be resolved.
 */
export function resolveLoopsThemeStyles(input: {
  style: LoopsStyleAttrs;
  themes: readonly Theme[];
}): ThemeStyles {
  const named = input.style.themeId
    ? input.themes.find((theme) => theme.id === input.style.themeId)?.styles
    : undefined;
  const base = named ?? input.themes.find((theme) => theme.isDefault)?.styles ?? {};
  return { ...base, ...input.style.overrides };
}

function cssLength(value: number | string | undefined): string | undefined {
  if (value === undefined) {
    return undefined;
  }
  return typeof value === "number" ? `${value}px` : value;
}

function cssLineHeight(value: number | string | undefined): string | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (typeof value === "number") {
    return value > 10 ? `${value}%` : String(value);
  }
  return value;
}

function cssRule(property: string, value: string | undefined): string {
  return value === undefined ? "" : `${property}:${value};`;
}

/** Compile merged theme styles to the CSS used by the rendered document. */
export function renderLoopsThemeCss(styles: ThemeStyles): string {
  const border = [cssLength(styles.borderWidth), styles.borderColor]
    .filter((part) => part !== undefined)
    .join(" ");
  const buttonBorder = [cssLength(styles.buttonBorderWidth), styles.buttonBorderColor]
    .filter((part) => part !== undefined)
    .join(" ");
  const heading = (level: 1 | 2 | 3): string => {
    const color = styles[`heading${level}Color` as const];
    const fontSize = styles[`heading${level}FontSize` as const];
    const lineHeight = styles[`heading${level}LineHeight` as const];
    const letterSpacing = styles[`heading${level}LetterSpacing` as const];
    return (
      cssRule("color", color) +
      cssRule("font-size", cssLength(fontSize)) +
      cssRule("line-height", cssLineHeight(lineHeight)) +
      cssRule("letter-spacing", cssLength(letterSpacing))
    );
  };
  return (
    `.lmx-page{${cssRule("background-color", styles.backgroundColor)}` +
    `${cssRule("padding", joinLengths(styles.backgroundYPadding, styles.backgroundXPadding))}margin:0;}` +
    `.lmx-body{max-width:600px;margin:0 auto;box-sizing:border-box;` +
    `${cssRule("background-color", styles.bodyColor)}` +
    `${cssRule("padding", joinLengths(styles.bodyYPadding, styles.bodyXPadding))}` +
    `${cssRule("border", border || undefined)}` +
    `${cssRule("border-radius", cssLength(styles.borderRadius))}` +
    `${cssRule("font-family", fontStack(styles.bodyFontFamily, styles.bodyFontCategory))}` +
    `${cssRule("color", styles.textBaseColor)}` +
    `${cssRule("font-size", cssLength(styles.textBaseFontSize))}` +
    `${cssRule("line-height", cssLineHeight(styles.textBaseLineHeight))}` +
    `${cssRule("letter-spacing", cssLength(styles.textBaseLetterSpacing))}}` +
    `.lmx-body a{${cssRule("color", styles.textLinkColor)}}` +
    `.lmx-h1{${heading(1)}margin:0 0 16px;}` +
    `.lmx-h2{${heading(2)}margin:0 0 12px;}` +
    `.lmx-h3{${heading(3)}margin:0 0 8px;}` +
    `.lmx-p{margin:0 0 12px;}` +
    `.lmx-quote{margin:0 0 12px;padding-left:12px;border-left:3px solid ${styles.dividerColor ?? "#e5e7eb"};}` +
    `.lmx-code{margin:0 0 12px;padding:12px;border-radius:6px;background:rgba(0,0,0,0.05);font-family:ui-monospace,monospace;font-size:13px;white-space:pre-wrap;}` +
    `.lmx-btn{display:inline-block;text-decoration:none;box-sizing:border-box;` +
    `${cssRule("background-color", styles.buttonBodyColor)}` +
    `${cssRule("color", styles.buttonTextColor)}` +
    `${cssRule("font-size", cssLength(styles.buttonTextFontSize))}` +
    `${cssRule("border", buttonBorder || undefined)}` +
    `${cssRule("border-radius", cssLength(styles.buttonBorderRadius))}` +
    `${cssRule("padding", joinLengths(styles.buttonBodyYPadding, styles.buttonBodyXPadding))}}` +
    `.lmx-btn-label{margin:0;}` +
    `.lmx-divider{margin:16px 0;${cssRule(
      "border-top",
      styles.dividerBorderWidth !== undefined || styles.dividerColor
        ? `${cssLength(styles.dividerBorderWidth) ?? "1px"} solid ${styles.dividerColor ?? "#e5e7eb"}`
        : undefined,
    )}}` +
    `.lmx-img{max-width:100%;height:auto;}` +
    `.lmx-static{margin:0;font:inherit;white-space:normal;}` +
    `.lmx-meta{font-size:12px;opacity:0.7;margin:0 0 4px;}`
  );
}

function joinLengths(
  vertical: number | string | undefined,
  horizontal: number | string | undefined,
): string | undefined {
  const top = cssLength(vertical);
  const side = cssLength(horizontal);
  if (top === undefined && side === undefined) {
    return undefined;
  }
  return `${top ?? "0"} ${side ?? top ?? "0"}`;
}

function fontStack(family: string | undefined, category: string | undefined): string | undefined {
  const quoted = family ? `"${family}"` : undefined;
  if (quoted && category) {
    return `${quoted},${category}`;
  }
  return quoted ?? category;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

const TEXT_BLOCK_CLASSES: Record<LoopsTextBlockKind, string> = {
  h1: "lmx-h1",
  h2: "lmx-h2",
  h3: "lmx-h3",
  paragraph: "lmx-p",
  quote: "lmx-quote",
  code: "lmx-code",
  button: "lmx-btn-label",
  listItem: "lmx-li",
};

function renderTextBlock({ block, text, href }: LoopsTextBlock, field: string | null): string {
  const marker = field === null ? "" : ` ${LOOPS_FIELD_ATTR}="${field}"`;
  const inner = `<div class="${TEXT_BLOCK_CLASSES[block]}"${marker}>${escapeHtml(text)}</div>`;
  if (block === "button" && href) {
    return `<div class="lmx-btn-wrap"><a class="lmx-btn" href="${escapeHtml(unescapeHtml(href))}">${inner}</a></div>`;
  }
  return inner;
}

/** Renders content blocks. Those of a component are static: other emails share them. */
function renderContentBlocks(
  blocks: readonly LoopsContentBlock[],
  components: ReadonlyMap<string, string> | null,
): string {
  const parts: string[] = [];
  let segments = 0;
  let alts = 0;
  let openList: "ol" | "ul" | null = null;
  const isStatic = components === null;

  const setList = (list: "ol" | "ul" | null) => {
    if (openList === list) return;
    if (openList) parts.push(`</${openList}>`);
    if (list) parts.push(`<${list} class="lmx-list">`);
    openList = list;
  };

  for (const block of blocks) {
    if (block.kind === "text") {
      const field = isStatic ? null : `segment-${segments}`;
      segments += 1;
      const rendered = renderTextBlock(block, field);
      const isItem = block.block === "listItem";
      setList(isItem ? (block.ordered ? "ol" : "ul") : null);
      parts.push(isItem ? `<li class="lmx-li-item">${rendered}</li>` : rendered);
      continue;
    }
    setList(null);
    if (block.kind === "image") {
      let marker = "";
      if (!isStatic && block.translatable) {
        marker = ` ${LOOPS_FIELD_ATTR}="alt-${alts}"`;
        alts += 1;
      }
      parts.push(
        `<div class="lmx-img-wrap"><img class="lmx-img"${marker} src="${escapeHtml(block.src)}" alt="${escapeHtml(block.alt)}"></div>`,
      );
    } else if (block.kind === "divider") {
      parts.push('<div class="lmx-divider" role="separator"></div>');
    } else {
      const lmx = block.componentId ? components?.get(block.componentId) : undefined;
      if (lmx) {
        // Text in a pre element is not offered for translation.
        parts.push(
          `<pre class="lmx-static">${renderContentBlocks(extractLoopsContentBlocks(lmx), null)}</pre>`,
        );
      }
    }
  }
  setList(null);
  return parts.join("");
}

/**
 * Renders the email as a styled HTML document for File view. Each text that a push can write back
 * carries `data-hl-loops-field`.
 */
export function renderLoopsEmailDocument(input: {
  subject: string;
  previewText?: string;
  lmx: string;
  styles?: ThemeStyles;
  components?: ReadonlyMap<string, string>;
}): string {
  const css = input.styles ? renderLoopsThemeCss(input.styles) : "";
  return [
    "<!doctype html>",
    '<html><head><meta charset="utf-8">',
    css ? `<style>${css}</style>` : "",
    "</head>",
    '<body class="lmx-page">',
    `<div class="lmx-meta" ${LOOPS_FIELD_ATTR}="subject">${escapeHtml(input.subject)}</div>`,
    input.previewText
      ? `<div class="lmx-meta" ${LOOPS_FIELD_ATTR}="previewText">${escapeHtml(input.previewText)}</div>`
      : "",
    '<div class="lmx-body">',
    renderContentBlocks(extractLoopsContentBlocks(input.lmx), input.components ?? new Map()),
    "</div></body></html>",
  ].join("");
}
