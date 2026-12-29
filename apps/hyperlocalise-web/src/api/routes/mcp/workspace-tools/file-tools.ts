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

import { type ProjectFileContentEditorQueueSegment } from "@/api/routes/project/project.schema";
import {
  projectFileCatQueueFilterSchema,
  projectFileCatQueueSortSchema,
} from "@/lib/projects/content-editor/queue-filter-schema";
import {
  MAX_SKIPPED_IMPORT_KEYS,
  type TranslationFileImportRecord,
  type TranslationImportSkipReason,
  translationImportSkipReasons,
} from "@/lib/projects/files/translation-file-import-state-schema";
import { createGoSvcServerClient } from "@/lib/go-svc/go-svc-server-client";
import { isErr } from "@/lib/primitives/result/results";
import { safeJsonParse } from "@/lib/primitives/safeJsonParse/safeJsonParse";

import { uploadedBytes, uploadedFileFields } from "./uploaded-file";
import { resolveProject } from "./workspace-resolvers";
import { localeField, projectField, sourcePathField } from "./workspace-tool-fields";
import {
  CHANGE_ONCE_TOOL,
  CHANGE_TOOL,
  invalidInput,
  READ_TOOL,
  registerWorkspaceTool,
  WorkspaceToolError,
  type WorkspaceToolContext,
  type WorkspaceToolRegistry,
} from "./workspace-tool";

/** go-svc reads at most this many strings' translations at once. */
const EXPORT_PAGE_SIZE = 50;
/** The export comes back in the answer, so it stays small enough for a client to read. */
const EXPORT_MAX_STRINGS = 500;

async function collectExportRows(
  { client, org, signal }: WorkspaceToolContext,
  project: { id: string; sourceLocale: string | null },
  {
    offset,
    limit,
    ...query
  }: {
    sourcePath: string;
    targetLocale: string;
    offset: number;
    limit: number;
    queueFilter?: z.output<typeof projectFileCatQueueFilterSchema>;
    queueSort?: z.output<typeof projectFileCatQueueSortSchema>;
    search?: string;
    grouped?: "true";
  },
) {
  const segments: ProjectFileContentEditorQueueSegment[] = [];
  let more = true;
  while (more && segments.length < limit) {
    const pageSize = Math.min(EXPORT_PAGE_SIZE, limit - segments.length);
    const { contentEditorQueue: page } = await client.cat.queue(
      org,
      project.id,
      { ...query, offset: offset + segments.length, limit: pageSize },
      { signal },
    );
    segments.push(...page.segments);
    more = page.pagination?.hasMore ?? page.segments.length === pageSize;
  }

  const pathOf = (segment: ProjectFileContentEditorQueueSegment) =>
    segment.sourcePath ?? query.sourcePath;
  const targets = new Map<string, { text: string; status?: string; origin?: string } | null>();
  for (let start = 0; start < segments.length; start += EXPORT_PAGE_SIZE) {
    const batch = segments.slice(start, start + EXPORT_PAGE_SIZE);
    const answer = await client.cat.targets(
      org,
      project.id,
      {
        segments: batch.map((segment) => ({
          externalStringId: segment.externalStringId,
          sourcePath: pathOf(segment),
        })),
        targetLocales: [query.targetLocale],
      },
      { signal },
    );
    for (const row of answer.targets) {
      targets.set(row.externalStringId, row.targets[query.targetLocale] ?? null);
    }
  }

  return {
    more,
    strings: segments.map((segment) => ({
      id: segment.externalStringId,
      key: segment.key,
      sourcePath: pathOf(segment),
      status: targets.get(segment.externalStringId)?.status ?? null,
    })),
    rows: segments.map((segment) => {
      const target = targets.get(segment.externalStringId);
      return {
        key: segment.key,
        sourceText: segment.sourceText,
        targetText: target?.text ?? "",
        sourceLocale: project.sourceLocale ?? "",
        targetLocale: query.targetLocale,
        sourcePath: pathOf(segment),
        ...(target?.origin ? { origin: target.origin } : {}),
        ...(segment.inlineTags ? { inlineTags: segment.inlineTags } : {}),
      };
    }),
  };
}

const SKIP_REASONS: Record<TranslationImportSkipReason, string> = {
  keptApproved: "The current translation is approved. Import with overwriteApproved to replace it.",
  equalToSource: "The text equals the source. Import with allowEqualToSource to keep it.",
  hidden: "The string is hidden.",
  locked: "The string is locked in this locale.",
  qaMustFix: "The text fails a QA check that the project marks as must fix.",
  empty: "The file has no text for the string.",
  unmatched: "The source file has no string with this key.",
};

function describeImport({ id, sourcePath, locale, state }: TranslationFileImportRecord) {
  const base = { importId: id, sourcePath, locale, status: state.status };
  if (state.status === "failed") return { ...base, error: state.error };
  if (state.status !== "imported") return base;
  const skipped = translationImportSkipReasons.flatMap((reason) => {
    const count = state[reason] ?? 0;
    if (count === 0) return [];
    return [{ reason, message: SKIP_REASONS[reason], count, keys: state.skippedKeys?.[reason] }];
  });
  return {
    ...base,
    imported: state.imported,
    unchanged: state.unchanged ?? 0,
    skippedCount: skipped.reduce((sum, { count }) => sum + count, 0),
    skipped,
  };
}

export function registerFileMcpTools(registry: WorkspaceToolRegistry) {
  registerWorkspaceTool(
    registry,
    "import_translations",
    {
      title: "Import a translated file",
      description:
        "Import a translated file into one locale of a source file, in the background. Changed strings go to review. It leaves out approved translations and text equal to the source unless the options below allow them, and always hidden and locked strings and text that fails a must-fix QA check. Call get_import with the returned importId to see what was imported and what was skipped. Confirm the file and locale with the user first.",
      annotations: CHANGE_TOOL,
      input: z.object({
        project: projectField,
        sourcePath: sourcePathField.describe("The source file the translations belong to."),
        locale: localeField.describe("The locale the file is in."),
        ...uploadedFileFields,
        overwriteApproved: z
          .boolean()
          .optional()
          .describe(
            "Also replace approved translations; the new text goes to review. Needs the right to approve in this locale. Ask the user first. Defaults to false.",
          ),
        allowEqualToSource: z
          .boolean()
          .optional()
          .describe(
            "Also import text that equals the source, such as a product name. Defaults to false.",
          ),
      }),
    },
    async (
      { project, sourcePath, locale, filename, content, contentBase64, ...protections },
      context,
    ) => {
      const { client, org, signal } = context;
      const bytes = uploadedBytes({ content, contentBase64 });
      const { id } = await resolveProject(context, project);
      const { import: queued } = await client.project.importTranslations(
        org,
        id,
        {
          sourcePath,
          locale,
          filename,
          contentBase64: bytes.toString("base64"),
          ...protections,
        },
        { signal },
      );
      return { importId: queued.id, status: "queued", sourcePath, locale };
    },
  );

  registerWorkspaceTool(
    registry,
    "get_import",
    {
      title: "Get the result of an import",
      description: `Read how an import_translations call went: its status, how many strings it imported, and how many it skipped for each reason, with up to ${MAX_SKIPPED_IMPORT_KEYS} of their keys, very long ones shortened. While the status is queued, waiting_for_source or importing, call again later.`,
      annotations: READ_TOOL,
      input: z.object({
        project: projectField,
        importId: z.string().trim().min(1).max(128).describe("importId from import_translations."),
      }),
    },
    async ({ project, importId }, context) => {
      const { client, org, signal } = context;
      const { id } = await resolveProject(context, project);
      const { import: record } = await client.project.translationImport(org, id, importId, {
        signal,
      });
      return describeImport(record);
    },
  );

  registerWorkspaceTool(
    registry,
    "translate_file",
    {
      title: "Translate a file with AI",
      description:
        "Queue AI translation of one source file into the given locales. It uses the workspace's AI credits, so confirm the file and locales with the user first. Follow the job with get_job. The same call while that job is open answers with it, and `alreadyQueued` is true.",
      annotations: CHANGE_ONCE_TOOL,
      input: z.object({
        project: projectField,
        sourcePath: sourcePathField.describe("The source file to translate."),
        locales: z.array(localeField).min(1).max(50).describe("Target locales."),
        forceEmpty: z
          .boolean()
          .optional()
          .describe("Also fill strings that have no translation yet."),
      }),
    },
    async ({ project, ...body }, context) => {
      const { client, org } = context;
      const { id } = await resolveProject(context, project);
      // Not stopped with the call: a repeated call has to find a started job or none.
      const result = await registry.repeatedCalls.translateFile({ projectId: id, ...body }, () =>
        client.project.translateFile(org, id, body),
      );
      const jobId = result.created ? result.created.jobId : result.repeatedId;
      return {
        jobId: typeof jobId === "string" ? jobId : null,
        sourcePath: body.sourcePath,
        alreadyQueued: !result.created,
      };
    },
  );

  registerWorkspaceTool(
    registry,
    "file_settings",
    {
      title: "Read or change file settings",
      description:
        "Read or change how a native file is split into segments, its placeholder syntax, or its import filters. Leave out `settings` to read them. Read them first and confirm a change with the user.",
      annotations: CHANGE_TOOL,
      input: z.object({
        project: projectField,
        sourcePath: sourcePathField.describe("The file."),
        kind: z
          .enum(["segmentation", "placeholder", "import"])
          .describe("Segmentation, placeholder syntax, or import filters."),
        settings: z
          .string()
          .max(100_000)
          .optional()
          .describe("The settings to save, as a JSON object. Leave out to read."),
      }),
    },
    async ({ project, sourcePath, kind, settings }, context) => {
      const { client, org, signal } = context;
      const parsed = settings === undefined ? null : safeJsonParse(settings);
      if (parsed && isErr(parsed)) throw invalidInput("settings is not valid JSON.");
      const { id } = await resolveProject(context, project);
      if (!parsed) {
        const current = await client.project.fileSettings(
          org,
          id,
          { sourcePath, kind },
          { signal },
        );
        return { kind, sourcePath, settings: current.settings ?? null };
      }
      const saved = await client.project.updateFileSettings(
        org,
        id,
        { sourcePath, kind, settings: parsed.value },
        { signal },
      );
      return { kind, sourcePath, settings: saved.settings ?? parsed.value };
    },
  );

  registerWorkspaceTool(
    registry,
    "use_translation_as_source",
    {
      title: "Send a translation to another project",
      description:
        "Use one locale of a Word or Excel file as a source file of another project, on that project's default branch. Confirm both projects with the user first.",
      annotations: CHANGE_TOOL,
      input: z.object({
        project: projectField.describe("The project whose translation is sent."),
        sourcePath: sourcePathField.describe("The file."),
        locale: localeField.describe("The locale to send."),
        destination: projectField.describe("The project that receives the file."),
        replaceVersionId: z
          .string()
          .max(128)
          .optional()
          .describe("The destination version the user chose to replace."),
      }),
    },
    async ({ project, destination, ...body }, context) => {
      const { client, org, signal } = context;
      const [source, target] = [
        await resolveProject(context, project),
        await resolveProject(context, destination),
      ];
      await client.project.useTranslationAsSource(
        org,
        source.id,
        { ...body, destinationProjectId: target.id },
        { signal },
      );
      return { sent: true, sourcePath: body.sourcePath, destinationProjectId: target.id };
    },
  );

  registerWorkspaceTool(
    registry,
    "export_editor_strings",
    {
      title: "Export strings as a bilingual file",
      description:
        "Export the strings that match a filter as a CSV, TMX or XLIFF file with source and translation, returned as text. `strings` gives the ID, key and review status of each exported string; `status` is null without a translation. Match them to the file by `key` and `sourcePath`, not by position, because an XLIFF file groups strings by source file. In a CSV, a cell that a spreadsheet would run as a formula starts with an apostrophe, and `escaped_columns` names those cells. At most 500 strings a call; when `truncated` is true, call again with `offset` set to `nextOffset`.",
      annotations: READ_TOOL,
      input: z.object({
        project: projectField,
        sourcePath: sourcePathField.describe("The file, or * for every file."),
        targetLocale: localeField.describe("The locale to export."),
        format: z.enum(["csv", "tmx", "xlf", "xliff"]),
        queueFilter: projectFileCatQueueFilterSchema
          .optional()
          .describe("Only strings in this state (default all)."),
        queueSort: projectFileCatQueueSortSchema.optional(),
        search: z.string().max(256).optional().describe("Only strings matching this text."),
        grouped: z.boolean().optional().describe("One row per group of identical source strings."),
        offset: z.int().min(0).optional().describe("Strings to skip."),
        limit: z
          .int()
          .min(1)
          .max(EXPORT_MAX_STRINGS)
          .optional()
          .describe("Strings to export (default 500)."),
      }),
    },
    async ({ project, format, grouped, offset = 0, limit, ...query }, context) => {
      const record = await resolveProject(context, project);
      const { rows, strings, more } = await collectExportRows(context, record, {
        ...query,
        offset,
        limit: limit ?? EXPORT_MAX_STRINGS,
        ...(grouped ? { grouped: "true" as const } : {}),
      });
      if (rows.length === 0) {
        throw new WorkspaceToolError("no_strings_found", "No strings match this export.");
      }
      // The rows were read as the signed-in person; this only turns them into a file.
      const file = await createGoSvcServerClient().editorExport.serializeFiltered(
        { format, rows },
        { signal: context.signal },
      );
      return {
        format,
        contentType: file.contentType,
        content: await file.blob.text(),
        rowCount: rows.length,
        strings,
        truncated: more,
        nextOffset: more ? offset + rows.length : null,
      };
    },
  );
}
