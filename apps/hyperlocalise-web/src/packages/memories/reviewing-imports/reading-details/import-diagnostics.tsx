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
import { FormattedMessage } from "react-intl";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { List, ListItem } from "@/components/ui/list";
import { Section } from "@/components/ui/section";
import { StatusBadge } from "@/components/ui/status-badge";
import { Text } from "@/components/ui/typography";

import type { MemoryImport } from "../memory-import";
import { memoryImportReportMessages as messages } from "../memory-import-report.messages";
import type { MemoryImportDiagnostic } from "../memory-import-review";

export function ImportDiagnosticList({ diagnostics }: { diagnostics: MemoryImportDiagnostic[] }) {
  return (
    <List variant="divided" frame="outline">
      {diagnostics.map((diagnostic, index) => (
        <ListItem key={`${diagnostic.code}-${diagnostic.unitIndex ?? index}`}>
          <Rows spacing="0.5u">
            <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false}>
              <StatusBadge status={diagnostic.severity === "error" ? "failed" : "problem"}>
                <FormattedMessage
                  {...(diagnostic.severity === "error" ? messages.isError : messages.isWarning)}
                />
              </StatusBadge>
              {diagnostic.unitIndex !== undefined ? (
                <Text tagName="span" size="xsmall" tone="subtle">
                  <FormattedMessage
                    {...messages.diagnosticUnit}
                    values={{ unit: diagnostic.unitIndex }}
                  />
                </Text>
              ) : null}
              {diagnostic.tuid ? (
                <Text tagName="span" size="xsmall" tone="subtle" breakBehavior="anywhere">
                  <FormattedMessage {...messages.unitName} values={{ name: diagnostic.tuid }} />
                </Text>
              ) : null}
            </Row>
            <Text size="small" breakBehavior="anywhere">
              {diagnostic.message}
            </Text>
          </Rows>
        </ListItem>
      ))}
    </List>
  );
}

/** What the importer said about the file, apart from the rows it left out. */
export function ImportDiagnostics({
  memoryImport,
  diagnostics,
}: {
  memoryImport: MemoryImport;
  diagnostics: MemoryImportDiagnostic[];
}) {
  const expired = memoryImport.diagnosticsAvailability === "expired";
  if (!expired && diagnostics.length === 0) return null;
  return (
    <Section title={<FormattedMessage {...messages.diagnostics} />}>
      {expired ? (
        <Alert intent="neutral" announce="static">
          <AlertTitle>
            <FormattedMessage {...messages.diagnosticsExpiredTitle} />
          </AlertTitle>
          <AlertDescription>
            <FormattedMessage {...messages.diagnosticsExpiredDescription} />
          </AlertDescription>
        </Alert>
      ) : (
        <Rows spacing="1u">
          <ImportDiagnosticList diagnostics={diagnostics} />
          {memoryImport.diagnosticsTruncated ? (
            <Text size="small" tone="subtle">
              <FormattedMessage {...messages.diagnosticsTruncatedDescription} />
            </Text>
          ) : null}
        </Rows>
      )}
    </Section>
  );
}
