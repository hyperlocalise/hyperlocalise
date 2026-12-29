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
import { countProjectKeyStatesByLocale } from "@/lib/projects/translations/project-translation-service";

export const MCP_PROJECT_STATUS_COVERAGE_SOURCE = "native_overlay" as const;

export type McpProjectLocaleStatus = {
  locale: string;
  total: number;
  translated: number;
  untranslated: number;
  needsReview: number;
  approved: number;
  hidden: number;
  removed: number;
};

/** Says what the numbers count: a project's and a file's differ, and other tools list fewer. */
export const MCP_PROJECT_STATUS_COUNTS =
  "`locales` counts the strings of the whole project; `files` counts one file's. `total` is every string the source files hold now, hidden ones included, as in list_translations. `hidden` strings that are also `removed` (no longer in their source file) are not in `total`.";

export type McpProjectStatus = {
  projectId: string;
  sourceLocale: string | null;
  targetLocales: string[];
  coverageSource: typeof MCP_PROJECT_STATUS_COVERAGE_SOURCE;
  counts: string;
  locales: McpProjectLocaleStatus[];
  files?: Array<{
    sourcePath: string;
    locales: McpProjectLocaleStatus[];
  }>;
};

async function countLocales(
  input: Parameters<typeof countProjectKeyStatesByLocale>[0],
): Promise<McpProjectLocaleStatus[]> {
  const counts = await countProjectKeyStatesByLocale(input);
  return counts.map((count) => ({ ...count, translated: count.needsReview + count.approved }));
}

export async function loadMcpProjectStatus(input: {
  organizationId: string;
  projectId: string;
  sourceLocale: string | null;
  targetLocales: string[];
  sourcePath?: string;
}): Promise<McpProjectStatus> {
  const locales = await countLocales({
    organizationId: input.organizationId,
    projectId: input.projectId,
    targetLocales: input.targetLocales,
  });

  const status: McpProjectStatus = {
    projectId: input.projectId,
    sourceLocale: input.sourceLocale,
    targetLocales: input.targetLocales,
    coverageSource: MCP_PROJECT_STATUS_COVERAGE_SOURCE,
    counts: MCP_PROJECT_STATUS_COUNTS,
    locales,
  };

  if (!input.sourcePath) {
    return status;
  }

  return {
    ...status,
    files: [
      {
        sourcePath: input.sourcePath,
        locales: await countLocales({
          organizationId: input.organizationId,
          projectId: input.projectId,
          targetLocales: input.targetLocales,
          sourcePaths: [input.sourcePath],
        }),
      },
    ],
  };
}
