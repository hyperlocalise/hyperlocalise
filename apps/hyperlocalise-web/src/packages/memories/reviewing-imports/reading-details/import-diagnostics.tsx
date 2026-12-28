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
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { List } from "@/components/ui/list";
import { TypographyP } from "@/components/ui/typography";

import type { MemoryImport } from "../memory-import";
import { memoryImportReportMessages as messages } from "../memory-import-report.messages";
import type { MemoryImportDiagnostic } from "../memory-import-review";

export function ImportDiagnosticList({ diagnostics }: { diagnostics: MemoryImportDiagnostic[] }) {
  return (
    <List variant="divided" frame="outline">
      {diagnostics.map((diagnostic, index) => (
        <Box
          tagName="li"
          key={`${diagnostic.code}-${diagnostic.unitIndex ?? index}`}
          padding="1.5u"
          display="flex"
          flexDirection="column"
          spacing="0.5u"
        >
          <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false}>
            <Badge variant={diagnostic.severity === "error" ? "destructive" : "warning"}>
              {diagnostic.severity}
            </Badge>
            <code className="text-xs text-muted-foreground">{diagnostic.code}</code>
            {diagnostic.unitIndex !== undefined ? (
              <TypographyP size="xsmall" tone="subtle">
                <FormattedMessage
                  {...messages.diagnosticUnit}
                  values={{ unit: diagnostic.unitIndex }}
                />
              </TypographyP>
            ) : null}
            {diagnostic.tuid ? (
              <code className="text-xs text-muted-foreground">TUID {diagnostic.tuid}</code>
            ) : null}
          </Row>
          <TypographyP size="small">{diagnostic.message}</TypographyP>
        </Box>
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
  return (
    <Card>
      <CardHeader>
        <CardTitle typographyRole="section-title">
          <FormattedMessage {...messages.diagnostics} />
        </CardTitle>
      </CardHeader>
      <CardContent spacing="2u">
        {memoryImport.diagnosticsAvailability === "expired" ? (
          <Alert>
            <AlertTitle>
              <FormattedMessage {...messages.diagnosticsExpiredTitle} />
            </AlertTitle>
            <AlertDescription>
              <FormattedMessage {...messages.diagnosticsExpiredDescription} />
            </AlertDescription>
          </Alert>
        ) : (
          <>
            {memoryImport.diagnosticsTruncated ? (
              <Alert>
                <AlertTitle>
                  <FormattedMessage {...messages.diagnosticsTruncatedTitle} />
                </AlertTitle>
                <AlertDescription>
                  <FormattedMessage {...messages.diagnosticsTruncatedDescription} />
                </AlertDescription>
              </Alert>
            ) : null}
            {diagnostics.length > 0 ? (
              <ImportDiagnosticList diagnostics={diagnostics} />
            ) : (
              <TypographyP size="small" tone="subtle">
                <FormattedMessage {...messages.noDiagnostics} />
              </TypographyP>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
