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
import type { CliImportSettings } from "@/lib/projects/files/import-settings-cli";
import {
  INLINE_TAG_PLACEHOLDER,
  inlineTagsMatch,
} from "@/lib/projects/translations/inline-tag-match";
import { z } from "zod";

export const fileTranslationReportSchema = z.object({
  deferredByLimit: z.number().int().nonnegative(),
  succeeded: z.number().int().nonnegative(),
  failed: z.number().int().nonnegative(),
});

export type FileTranslationReport = z.infer<typeof fileTranslationReportSchema>;

const CLI_TASK_FAILURE_MARKER = /run completed with failures:\s*\d+/;

/** Task-level `hl run` failures are progress when some keys succeeded.
 * Other nonzero exits (output write, lock save) stay fatal even if the
 * report already counted successes. */
export function isFileTranslationCliHardFailure(
  progress: Pick<FileTranslationReport, "succeeded" | "failed">,
  exitCode: number,
  output = "",
): boolean {
  if (exitCode !== 0 && !CLI_TASK_FAILURE_MARKER.test(output)) {
    return true;
  }
  if (progress.succeeded > 0) {
    return false;
  }
  return exitCode !== 0 || progress.failed > 0;
}

/**
 * Reads the strings `hl run` wrote from the written file. Every key must be there: the CLI
 * reported it written, so a missing one is a real gap.
 */
export function collectCompletedTranslationPageEntries(input: {
  keys: string[];
  extracted: Record<string, string>;
}): Record<string, string> {
  const collected: Record<string, string> = {};
  for (const key of input.keys) {
    const value = input.extracted[key];
    if (!value?.trim()) {
      throw new Error("completed translation is missing from output");
    }
    collected[key] = value;
  }
  // A translation may rightly equal its source on a whole page (brand names, en → en-GB). The
  // Excel reader reads mapped target columns for a target locale, so no source-echo check here.
  return collected;
}

/** Whether `text` is `tagged` with each inline-tag placeholder written out as markup. */
function isTaggedTextWrittenOut(tagged: string, text: string) {
  let from = 0;
  const pieces = tagged.split(INLINE_TAG_PLACEHOLDER);
  if (!text.startsWith(pieces[0]!) || !text.endsWith(pieces.at(-1)!)) {
    return false;
  }
  for (const piece of pieces) {
    const at = text.indexOf(piece, from);
    if (at === -1) return false;
    from = at + piece.length;
  }
  return true;
}

/**
 * `hl entries --source` lines a Markdown or AsciiDoc output up with its source, but writes links
 * and other inline markup out as text, while the source's strings hold placeholders for it.
 * `tagged` is the same file read on its own, with placeholders. A string takes its text from there
 * when that is the same translation and has the source's placeholders, so the editor shows tags.
 */
export function restoreInlineTagPlaceholders(input: {
  sourceEntries: Record<string, string>;
  aligned: Record<string, string>;
  tagged: Record<string, string>;
}): Record<string, string> {
  return Object.fromEntries(
    Object.entries(input.aligned).map(([key, text]) => {
      const source = input.sourceEntries[key] ?? "";
      const tagged = input.tagged[key];
      const restores =
        tagged !== undefined &&
        !inlineTagsMatch(source, text) &&
        inlineTagsMatch(source, tagged) &&
        isTaggedTextWrittenOut(tagged, text);
      return [key, restores ? tagged : text];
    }),
  );
}

/**
 * HTML keys are tag paths. Collect only the path keys `hl run` reported written: a string that
 * failed keeps its source in the file, and that text is not a translation.
 */
export function collectHtmlTranslationPageEntries(input: {
  sourceEntries: Record<string, string>;
  extracted: Record<string, string>;
  confirmed: Record<string, string>;
  writtenKeys: readonly string[];
}): Record<string, string> {
  const allowed = new Set(input.writtenKeys);
  const collected: Record<string, string> = {};
  for (const [key, sourceText] of Object.entries(input.sourceEntries)) {
    if (!sourceText?.trim() || key in input.confirmed || !allowed.has(key)) {
      continue;
    }
    const value = input.extracted[key];
    if (value?.trim()) {
      collected[key] = value;
    }
  }
  return collected;
}

export async function collectFileTranslationPageStep(input: {
  sandboxId: string;
  inputFilename: string;
  outputFilenames: Record<string, string>;
  sourceEntries: Record<string, string>;
  /** Names the source column when reading `.xlsx` outputs. */
  sourceLocale?: string;
  confirmed: Record<string, Record<string, string>>;
  /**
   * Keys `hl run --output-entries` reported written, by locale. Values are still read from the
   * written file, which has them as rendered (entities, layout whitespace).
   */
  writtenKeysByLocale: Record<string, string[]>;
  /**
   * The source's import settings, the same JSON `hl entries` and `hl run` already used. Mapped
   * Excel rows and JSON/HTML filters key the file differently than the default layout, so collect
   * must reread through them or written keys are missing from the extract.
   */
  importSettings?: CliImportSettings | null;
  /** Busts workflow step memoization when a new `hl run` finishes. */
  hlRunFingerprint?: string;
}) {
  "use step";
  const { readTranslatedFile, extractSandboxEntries, writeFileToSandbox } =
    await import("@/lib/translation/sandbox");
  const { hlEntriesPayloadToStringMap } = await import("@/lib/projects/files/hl-entries");
  const { sandboxEntriesLocaleOptions } = await import("@/lib/translation/sandbox-cli-release");
  const { extractHtmlIngestEntries, isHtmlTranslationSourcePath, utf8FromStoredFileContent } =
    await import("@/lib/projects/files/html-ingest-entries");
  const { IMPORT_SETTINGS_SANDBOX_FILENAME } =
    await import("@/lib/projects/files/import-settings-cli");
  let importSettingsPath: string | undefined;
  if (input.importSettings) {
    await writeFileToSandbox(
      input.sandboxId,
      IMPORT_SETTINGS_SANDBOX_FILENAME,
      Buffer.from(JSON.stringify(input.importSettings), "utf8"),
    );
    importSettingsPath = IMPORT_SETTINGS_SANDBOX_FILENAME;
  }
  const htmlSource = isHtmlTranslationSourcePath(input.inputFilename);
  const delta: Record<string, Record<string, string>> = {};
  for (const [locale, filename] of Object.entries(input.outputFilenames)) {
    const writtenKeys = input.writtenKeysByLocale[locale] ?? [];
    const confirmed = input.confirmed[locale] ?? {};
    if (htmlSource || isHtmlTranslationSourcePath(filename)) {
      if (writtenKeys.length === 0) continue;
      let extracted: Record<string, string>;
      if (importSettingsPath) {
        const htmlExtracted = await extractSandboxEntries(input.sandboxId, filename, {
          sourcePath: input.inputFilename,
          importSettingsPath,
        });
        if (!htmlExtracted.ok) throw new Error("failed to extract completed translations");
        extracted = hlEntriesPayloadToStringMap(htmlExtracted.entries);
      } else {
        extracted = extractHtmlIngestEntries(
          utf8FromStoredFileContent(await readTranslatedFile(input.sandboxId, filename)),
        );
      }
      const collected = collectHtmlTranslationPageEntries({
        sourceEntries: input.sourceEntries,
        extracted,
        confirmed,
        writtenKeys,
      });
      if (Object.keys(collected).length > 0) {
        delta[locale] = collected;
      }
      continue;
    }
    const keys = [...new Set(writtenKeys)].filter(
      (key) => input.sourceEntries[key]?.trim() && !(key in confirmed),
    );
    if (keys.length === 0) continue;
    const entriesOptions = {
      ...sandboxEntriesLocaleOptions(filename, input.sourceLocale, locale),
      ...(importSettingsPath ? { importSettingsPath } : {}),
    };
    const extracted = await extractSandboxEntries(input.sandboxId, filename, {
      sourcePath: input.inputFilename,
      ...entriesOptions,
    });
    if (!extracted.ok) throw new Error("failed to extract completed translations");
    let collected = collectCompletedTranslationPageEntries({
      keys,
      extracted: hlEntriesPayloadToStringMap(extracted.entries),
    });
    if (keys.some((key) => !inlineTagsMatch(input.sourceEntries[key]!, collected[key]!))) {
      const tagged = await extractSandboxEntries(input.sandboxId, filename, entriesOptions);
      if (tagged.ok) {
        collected = restoreInlineTagPlaceholders({
          sourceEntries: input.sourceEntries,
          aligned: collected,
          tagged: hlEntriesPayloadToStringMap(tagged.entries),
        });
      }
    }
    if (Object.keys(collected).length > 0) {
      delta[locale] = collected;
    }
  }
  return delta;
}
