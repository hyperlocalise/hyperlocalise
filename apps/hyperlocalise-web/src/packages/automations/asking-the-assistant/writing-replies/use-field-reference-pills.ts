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
import { useMemo } from "react";
import type { Components } from "@pierre/words/react";

const FIELD_REFERENCE = /`?(\{\{[^{}]*\}\})`?/g;
const WHOLE_REFERENCE = /^\{\{[^{}]*\}\}$/;
const FIELD_PILL_CLASS =
  "inline-flex h-5.5 items-center rounded-md border border-primary-border bg-primary-muted px-1.5 align-baseline text-xs font-medium text-primary";

const HTML_ENTITIES: Record<string, string> = {
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&#39;": "'",
};

function decodeHtml(html: string): string {
  return html.replace(/&(?:amp|lt|gt|quot|#39);/g, (entity) => HTML_ENTITIES[entity] ?? entity);
}

function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

/**
 * Reply text and how to draw it on a page that reads fields as `{{ }}` references: each reference
 * becomes a pill with the step's title and the field, as a setting shows it, whether the model
 * wrote it bare or as code.
 */
export function useFieldReferencePills(
  referenceLabel: ((reference: string) => string | null) | null,
): {
  prepare: (text: string) => string;
  components: Components | undefined;
} {
  return useMemo(() => {
    if (!referenceLabel) {
      return { prepare: (text: string) => text, components: undefined };
    }
    return {
      prepare: (text: string) => text.replace(FIELD_REFERENCE, "`$1`"),
      components: {
        // Hooks take and return HTML, so the reference is read from the escaped code element.
        inlineCode: (html) => {
          const text = decodeHtml(html.replace(/^<code[^>]*>|<\/code>$/g, "")).trim();
          const label = WHOLE_REFERENCE.test(text) ? referenceLabel(text) : null;
          return label
            ? `<span data-slot="field-pill" class="${FIELD_PILL_CLASS}">${escapeHtml(label)}</span>`
            : html;
        },
      },
    };
  }, [referenceLabel]);
}
