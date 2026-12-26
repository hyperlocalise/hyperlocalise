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
import type { ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { Card, CardAction, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Rows } from "@/components/ui/layout/rows";

import type { MemoryImport } from "../memory-import";
import { memoryImportReportMessages as messages } from "../memory-import-report.messages";
import type { MemoryImportOutcome } from "../memory-import-review";
import { ImportStatusBadge } from "./import-status-badge";

function MetadataItem({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <Rows spacing="0.5u" minWidth="0">
      <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
      <dd className="wrap-break-word text-sm text-foreground">{children}</dd>
    </Rows>
  );
}

/** Why an import or export failed. */
export function ImportFailureDetails({
  failureCode,
  failureMessage,
}: {
  failureCode: string | null;
  failureMessage?: string | null;
}) {
  const message = failureMessage?.trim();
  if (!failureCode && !message) return null;
  return (
    <>
      {failureCode ? (
        <MetadataItem label={<FormattedMessage {...messages.failureCode} />}>
          <code>{failureCode}</code>
        </MetadataItem>
      ) : null}
      {message ? (
        <MetadataItem label={<FormattedMessage {...messages.failureMessage} />}>
          {message}
        </MetadataItem>
      ) : null}
    </>
  );
}

/** Who ran it, when, on which file and with which options. */
export function ImportDetails({
  memoryImport,
  outcome,
  memoryName,
  filename,
}: {
  memoryImport: MemoryImport;
  outcome: MemoryImportOutcome | null;
  memoryName: string;
  filename: string;
}) {
  const intl = useIntl();
  return (
    <Card>
      <CardHeader>
        <CardTitle typographyRole="section-title">
          <FormattedMessage {...messages.overview} />
        </CardTitle>
        <CardAction>
          <ImportStatusBadge status={memoryImport.status} outcome={outcome} />
        </CardAction>
      </CardHeader>
      <CardContent>
        <dl className="grid gap-x-6 gap-y-5 sm:grid-cols-2 lg:grid-cols-3">
          <MetadataItem label={<FormattedMessage {...messages.translationMemory} />}>
            {memoryName}
          </MetadataItem>
          <MetadataItem
            label={
              <FormattedMessage
                {...(memoryImport.operation === "export" ? messages.exportedBy : messages.actor)}
              />
            }
          >
            {memoryImport.actorDisplayName || intl.formatMessage(messages.systemActor)}
          </MetadataItem>
          <MetadataItem label={<FormattedMessage {...messages.started} />}>
            {intl.formatDate(new Date(memoryImport.createdAt), {
              dateStyle: "medium",
              timeStyle: "short",
            })}
          </MetadataItem>
          <MetadataItem label={<FormattedMessage {...messages.completedAt} />}>
            {memoryImport.completedAt
              ? intl.formatDate(new Date(memoryImport.completedAt), {
                  dateStyle: "medium",
                  timeStyle: "short",
                })
              : intl.formatMessage(messages.unknown)}
          </MetadataItem>
          <MetadataItem label={<FormattedMessage {...messages.filename} />}>
            {filename}
          </MetadataItem>
          <MetadataItem label={<FormattedMessage {...messages.byteSize} />}>
            {memoryImport.sourceByteSize === null
              ? intl.formatMessage(messages.unknown)
              : intl.formatNumber(memoryImport.sourceByteSize, {
                  style: "unit",
                  unit: "byte",
                  unitDisplay: "short",
                })}
          </MetadataItem>
          <MetadataItem label={<FormattedMessage {...messages.format} />}>
            {memoryImport.format.toUpperCase()}
          </MetadataItem>
          <MetadataItem label={<FormattedMessage {...messages.sourceLanguage} />}>
            {memoryImport.headerSrclang || intl.formatMessage(messages.unknown)}
          </MetadataItem>
          <MetadataItem label={<FormattedMessage {...messages.status} />}>
            <ImportStatusBadge status={memoryImport.status} outcome={outcome} />
          </MetadataItem>
          <ImportFailureDetails
            failureCode={memoryImport.failureCode}
            failureMessage={memoryImport.failureMessage}
          />
          <MetadataItem label={<FormattedMessage {...messages.sha256} />}>
            <code className="wrap-anywhere">{memoryImport.sourceSha256}</code>
          </MetadataItem>
          <MetadataItem label={<FormattedMessage {...messages.options} />}>
            <pre className="overflow-x-auto whitespace-pre-wrap">
              {JSON.stringify(memoryImport.options, null, 2)}
            </pre>
          </MetadataItem>
        </dl>
      </CardContent>
    </Card>
  );
}
