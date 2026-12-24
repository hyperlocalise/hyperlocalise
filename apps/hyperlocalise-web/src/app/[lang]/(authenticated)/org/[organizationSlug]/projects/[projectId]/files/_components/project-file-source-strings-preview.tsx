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

import type { ProjectSourceStringsPreview } from "@/api/routes/project/project.schema";
import { ContentEditorMessagePreview } from "@/components/content-editor/message-format/content-editor-message-preview";
import { Rows } from "@/components/ui/layout/rows";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { TypographyP } from "@/components/ui/typography";
import type { SourceFileIngestState } from "@/lib/projects/files/source-file-ingest-state";

import { projectFileSourceStringsPreviewMessages as messages } from "./project-file-source-strings-preview.messages";
import { SourceFileIngestStatus } from "./source-file-ingest-status";

export function ProjectFileSourceStringsPreview({
  sourceStrings,
  ingestState,
  ingestError,
}: {
  sourceStrings?: ProjectSourceStringsPreview | null;
  ingestState?: SourceFileIngestState | null;
  ingestError?: string | null;
}) {
  if (!sourceStrings || sourceStrings.entries.length === 0) {
    return <SourceFileIngestStatus ingestState={ingestState} ingestError={ingestError} />;
  }

  return <SourceStringsTable preview={sourceStrings} />;
}

function SourceStringsTable({ preview }: { preview: ProjectSourceStringsPreview }) {
  const intl = useIntl();

  return (
    <Rows spacing="1.5u">
      <TypographyP size="xsmall" tone="subtle">
        <FormattedMessage
          {...(preview.truncated ? messages.stringCountTruncated : messages.stringCount)}
          values={{ count: preview.entries.length }}
        />
      </TypographyP>

      {preview.note ? (
        <TypographyP size="xsmall" tone="subtle">
          {preview.note}
        </TypographyP>
      ) : null}

      <Table minWidth="medium" maxHeight="medium" stickyHeader frame="outline">
        <TableHeader>
          <TableRow>
            <TableHead>
              <FormattedMessage {...messages.keyColumn} />
            </TableHead>
            <TableHead>
              <FormattedMessage {...messages.textColumn} />
            </TableHead>
            <TableHead>
              <FormattedMessage {...messages.contextColumn} />
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {preview.entries.map((entry) => (
            <TableRow key={entry.id ?? entry.key} alignY="top">
              <TableCell mono overflow="anywhere">
                {entry.key}
              </TableCell>
              <TableCell overflow="preserve" tone="subtlest">
                <ContentEditorMessagePreview message={entry.text} />
              </TableCell>
              <TableCell overflow="preserve" tone="subtle">
                {entry.context?.trim() ? entry.context : intl.formatMessage(messages.emptyContext)}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Rows>
  );
}
