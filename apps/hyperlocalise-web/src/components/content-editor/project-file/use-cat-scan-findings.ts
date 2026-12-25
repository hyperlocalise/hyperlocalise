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
import { useCallback, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";

import type {
  ContentEditorFormatCheck,
  ContentEditorSegment,
} from "@/packages/strings/describing-strings/string-types";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { createProjectQaReportClient } from "@/lib/qa/qa-report-client";
import {
  formatChecksFromScanFindings,
  type TranslationQaFindingLike,
} from "@/lib/qa/map-finding-to-format-check";
import { withoutAcceptedSpelling } from "@/lib/qa/merge-format-checks";
import type { TranslationQaSeverity } from "@/packages/qa/setting-checks/qa-check";

type CatScanFinding = TranslationQaFindingLike;

function findingKey(translationKeyId: string | null | undefined, key: string) {
  return translationKeyId ?? key;
}

export function useCatScanFindings(input: {
  organizationSlug: string;
  projectId: string;
  sourcePath: string;
  targetLocale: string;
  enabled: boolean;
  /** Whether the project's dictionaries accept a word in a text now. The scan may be older. */
  acceptsWord: (word: string, text: string) => boolean;
}) {
  const { acceptsWord } = input;
  const { client: goSvcClient } = useGoSvcClient();
  const projectQaReportClient = useMemo(
    () => createProjectQaReportClient(goSvcClient),
    [goSvcClient],
  );
  const query = useQuery({
    queryKey: [
      "cat-qa-scan-findings",
      input.organizationSlug,
      input.projectId,
      input.targetLocale,
      input.sourcePath,
    ],
    enabled:
      input.enabled && Boolean(input.organizationSlug && input.projectId && input.targetLocale),
    queryFn: async () => {
      const pageSize = 2000;
      const findings: CatScanFinding[] = [];
      let runId: string | null = null;
      for (let offset = 0; ; offset += pageSize) {
        const response = await projectQaReportClient.latestFindings({
          param: {
            organizationSlug: input.organizationSlug,
            projectId: input.projectId,
          },
          query: {
            locale: input.targetLocale,
            sourcePath: input.sourcePath,
            limit: String(pageSize),
            offset: String(offset),
          },
        });
        const body = response as {
          runId: string | null;
          findings: Array<{
            translationKeyId: string | null;
            key: string;
            sourcePath: string | null;
            targetLocale: string;
            checkType: string;
            severity: TranslationQaSeverity;
            category: string;
            message: string;
            relatedTokens: string[];
            sourceText: string;
            targetText: string;
            status?: "open" | "ignored" | "resolved";
          }>;
        };
        runId = body.runId;
        findings.push(...body.findings);
        if (body.findings.length < pageSize) {
          return { runId, findings };
        }
      }
    },
    staleTime: 30_000,
  });

  const findingsBySegment = useMemo(() => {
    const index = new Map<string, CatScanFinding[]>();
    for (const finding of query.data?.findings ?? []) {
      const id = findingKey(finding.translationKeyId, finding.key);
      const existing = index.get(id) ?? [];
      existing.push(finding);
      index.set(id, existing);
      if (finding.translationKeyId && finding.key !== finding.translationKeyId) {
        const byKey = index.get(finding.key) ?? [];
        byKey.push(finding);
        index.set(finding.key, byKey);
      }
    }
    return index;
  }, [query.data]);

  const getScanChecks = useCallback(
    (segment: ContentEditorSegment, value: string): ContentEditorFormatCheck[] => {
      const findings =
        findingsBySegment.get(segment.id) ?? findingsBySegment.get(segment.key) ?? [];
      return withoutAcceptedSpelling(
        formatChecksFromScanFindings(findings, segment, value),
        value,
        acceptsWord,
      );
    },
    [acceptsWord, findingsBySegment],
  );

  const runQaChecks = useCallback(
    async (segment: ContentEditorSegment, value: string): Promise<ContentEditorFormatCheck[]> =>
      getScanChecks(segment, value),
    [getScanChecks],
  );

  return {
    getScanChecks: input.enabled ? getScanChecks : undefined,
    runQaChecks: input.enabled ? runQaChecks : undefined,
    isLoading: query.isLoading,
  };
}
