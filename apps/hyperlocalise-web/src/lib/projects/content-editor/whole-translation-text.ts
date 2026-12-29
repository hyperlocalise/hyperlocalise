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
import {
  extractInternalMarkupSpans,
  type ContentEditorInternalMarkupSpan,
} from "@/packages/strings/showing-messages/internal-markup";
import { collectStandardMarkdownDelimiters } from "@/packages/strings/showing-messages/markdown-markup";
import { spanParagraphKey, withLeadingSpaceOf } from "@/lib/projects/files/segment-edits";

import type { ContentEditorFilteredExportRow } from "./content-editor-filtered-export";

/** Go names a placeholder by the first bytes of the hash of what it stands for. */
const PLACEHOLDER_HASH_BYTES = 6;
const LINE_BREAK_TAGS = ["<br>", "<br/>", "<br />"];
/** Families that stand for something people read or need, such as a link, code or a variable. */
const FAMILIES_FROM_SOURCE = new Set(["MD", "LQ"]);

export type WholeTranslationText = {
  text: string;
  /** Strings whose translation is in `text`. */
  copied: number;
  /** Strings without a translation. They are left out, so the text never mixes languages. */
  untranslated: number;
  /** Translations with a link, code or variable that could not be read from the source file. */
  incomplete: number;
};

function placeholderName(literal: string) {
  return literal.slice(1, -1);
}

async function placeholderHash(index: number, literal: string) {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(`${index}:${literal}`),
  );
  return Array.from(new Uint8Array(digest, 0, PLACEHOLDER_HASH_BYTES), (byte) =>
    byte.toString(16).padStart(2, "0"),
  )
    .join("")
    .toUpperCase();
}

/** Everything in a source file that may have become a placeholder in one of its strings. */
function markupInSource(sourceFile: string) {
  const text = sourceFile.replaceAll("\r\n", "\n");
  const literals = new Set<string>(["[", "!["]);
  for (const [literal] of text.matchAll(/\{\{[\s\S]*?\}\}|\{%[\s\S]*?%\}|<[^<>]+>/g)) {
    literals.add(literal);
  }
  // A code span or link ends in its own paragraph. A fence would pair up with the wrong backtick,
  // so each line is read by itself too.
  for (const part of [...text.split(/\n{2,}/), ...text.split("\n")]) {
    for (const [literal] of part.matchAll(/(?<!`)(`+)(?!`)[\s\S]*?(?<!`)\1(?!`)/g)) {
      literals.add(literal);
    }
    for (const { literal } of collectStandardMarkdownDelimiters(part)) {
      literals.add(literal);
    }
  }
  return [...literals];
}

/** Finds what placeholders stand for, by hashing the candidates the way Go does. */
function placeholderReader(sourceLiterals: readonly string[]) {
  const byIndex = new Map<string, Promise<Map<string, string>>>();
  const namesFor = (index: number, literals: readonly string[], cacheKey: string) => {
    let names = byIndex.get(cacheKey);
    if (!names) {
      names = Promise.all(
        literals.map(async (literal) => [await placeholderHash(index, literal), literal] as const),
      ).then((entries) => new Map(entries));
      byIndex.set(cacheKey, names);
    }
    return names;
  };
  return async ({ family, index, literal }: ContentEditorInternalMarkupSpan) => {
    const fromSource = FAMILIES_FROM_SOURCE.has(family);
    const names = await namesFor(
      index,
      fromSource ? sourceLiterals : LINE_BREAK_TAGS,
      `${fromSource ? "source" : "breaks"}:${index}`,
    );
    return names.get(placeholderName(literal).split("_")[1] ?? "");
  };
}

/**
 * A translation as people read it: a line break for a `<br>` or a joined paragraph, links, code and
 * variables as the source file writes them, and no formatting.
 */
async function readableTranslation(
  text: string,
  readPlaceholder: ReturnType<typeof placeholderReader>,
) {
  let out = "";
  let cursor = 0;
  let incomplete = false;
  for (const span of extractInternalMarkupSpans(text)) {
    out += text.slice(cursor, span.start);
    cursor = span.end;
    if (span.family === "JN") {
      out = `${out.trimEnd()}\n`;
    } else if (FAMILIES_FROM_SOURCE.has(span.family)) {
      const literal = await readPlaceholder(span);
      out += literal ?? "";
      incomplete ||= literal === undefined;
    } else if (span.family === "HT" && (await readPlaceholder(span))) {
      out += "\n";
    }
  }
  return { text: out + text.slice(cursor), incomplete };
}

/** Whether the source file is needed to write out these translations. */
function needsSourceFile(rows: readonly ContentEditorFilteredExportRow[]) {
  return rows.some((row) =>
    extractInternalMarkupSpans(row.targetText).some((span) =>
      FAMILIES_FROM_SOURCE.has(span.family),
    ),
  );
}

/**
 * The translations of a file as one plain text to paste, in the order of the file. Each string
 * starts a new line, and the sentences of one paragraph stay together.
 */
export async function wholeTranslationText(
  rows: readonly ContentEditorFilteredExportRow[],
  /** Reads the source file, which says what links and code in the strings look like. */
  loadSourceFile?: () => Promise<string>,
): Promise<WholeTranslationText> {
  // Without the source file the text is still worth having, and `incomplete` says what it lacks.
  const sourceFile =
    loadSourceFile && needsSourceFile(rows) ? await loadSourceFile().catch(() => "") : "";
  const readPlaceholder = placeholderReader(markupInSource(sourceFile));

  let text = "";
  let copied = 0;
  let untranslated = 0;
  let incomplete = 0;
  let lastParagraph: string | null = null;
  for (const row of rows) {
    // The line break at the end of a paragraph can be a part of its own, with nothing to translate.
    if (!row.sourceText.trim()) continue;
    if (!row.targetText.trim()) {
      untranslated += 1;
      continue;
    }
    const readable = await readableTranslation(row.targetText, readPlaceholder);
    const paragraph = spanParagraphKey(row.key);
    if (copied === 0) {
      text = readable.text;
    } else if (paragraph !== null && paragraph === lastParagraph) {
      text += withLeadingSpaceOf(row.sourceText, readable.text);
    } else {
      text = `${text.trimEnd()}\n${readable.text}`;
    }
    lastParagraph = paragraph;
    copied += 1;
    if (readable.incomplete) incomplete += 1;
  }
  return { text: text.trimEnd(), copied, untranslated, incomplete };
}
