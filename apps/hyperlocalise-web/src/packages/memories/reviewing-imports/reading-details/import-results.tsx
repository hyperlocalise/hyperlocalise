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
import { FormattedMessage, useIntl } from "react-intl";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Box } from "@/components/ui/layout/box";
import { TypographyP } from "@/components/ui/typography";

import type { MemoryImport } from "../memory-import";
import { memoryImportReportMessages as messages } from "../memory-import-report.messages";

const IMPORT_COUNT_FIELDS = [
  ["totalRead", messages.totalRead],
  ["created", messages.created],
  ["updated", messages.updated],
  ["variantCreated", messages.variants],
  ["skipped", messages.skipped],
  ["warned", messages.warnings],
  ["failed", messages.failedCount],
] as const;

type ImportCountItem = {
  label: (typeof IMPORT_COUNT_FIELDS)[number][1] | typeof messages.entriesExported;
  value: number;
};

export function memoryImportCountItems(attempt: {
  operation: "import" | "export";
  counts: Record<string, unknown> | null;
}): ImportCountItem[] {
  const counts = attempt.counts;
  if (!counts) return [];
  if (attempt.operation === "export") {
    const entries = counts.entries;
    return typeof entries === "number" && Number.isFinite(entries)
      ? [{ label: messages.entriesExported, value: entries }]
      : [];
  }
  return IMPORT_COUNT_FIELDS.map(([key, label]) => ({
    label,
    value: typeof counts[key] === "number" ? counts[key] : 0,
  }));
}

/** The counts of an export, or of an import that recorded no summary. */
export function ImportResults({ memoryImport }: { memoryImport: MemoryImport }) {
  const intl = useIntl();
  const countItems = memoryImportCountItems(memoryImport);
  return (
    <Card>
      <CardHeader>
        <CardTitle typographyRole="section-title">
          <FormattedMessage {...messages.results} />
        </CardTitle>
      </CardHeader>
      <CardContent>
        {countItems.length > 0 ? (
          <dl
            className={
              countItems.length === 1
                ? "grid max-w-xs gap-3"
                : "grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7"
            }
          >
            {countItems.map(({ label, value }) => (
              <Box key={label.id} borderRadius="panel" background="faint" padding="1.5u">
                <dt className="text-xs text-muted-foreground">
                  <FormattedMessage {...label} />
                </dt>
                <dd className="mt-1 text-xl font-semibold">{intl.formatNumber(value)}</dd>
              </Box>
            ))}
          </dl>
        ) : (
          <TypographyP size="small" tone="subtle">
            <FormattedMessage
              {...(memoryImport.operation === "export"
                ? messages.pendingExportCounts
                : messages.pendingCounts)}
            />
          </TypographyP>
        )}
      </CardContent>
    </Card>
  );
}
