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
import { useState, type ReactElement } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { List, ListItem } from "@/components/ui/list";
import { PageHeader } from "@/components/ui/page-header";
import { Text } from "@/components/ui/typography";

import type { GlossaryRun, GlossaryRunEntry } from "./glossary-exchange";
import { formatGlossaryRunName } from "./glossary-run-name";
import { glossaryRunMessages as messages } from "./glossary-runs.messages";
import { GlossaryRunStatusBadge } from "./naming-states/glossary-run-status-badge";

/** The page of one import or export: its files to download, and the problems it found. */
export function GlossaryRunReport({
  run,
  entries,
  glossaryName,
  backLink,
  onDownload,
}: {
  run: GlossaryRun;
  entries: readonly GlossaryRunEntry[];
  glossaryName?: string;
  backLink: ReactElement;
  /** Saves the exported file, or the glossary as it was before an import. Rejects if it can't. */
  onDownload: (file: "result" | "backup") => Promise<void>;
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const [downloading, setDownloading] = useState(false);
  const download = async (file: "result" | "backup") => {
    setDownloading(true);
    failure.clear();
    try {
      await onDownload(file);
    } catch {
      failure.show(intl.formatMessage(messages.downloadFailed));
    }
    setDownloading(false);
  };

  const canExportDownload =
    run.operation === "export" && run.status === "completed" && run.resultReady;
  const canBackupDownload =
    run.operation === "import" && run.status === "completed" && run.backupReady;
  return (
    <Box
      tagName="main"
      centered
      width="full"
      maxWidth="wide"
      display="grid"
      spacing="3u"
      paddingY="4u"
      data-testid="page-glossary-import"
    >
      <PageHeader
        titleVisibility="visible"
        back={{
          label: <FormattedMessage {...messages.backToHistory} />,
          link: backLink,
        }}
        title={formatGlossaryRunName(run, intl)}
        description={
          <>
            {glossaryName ? `${glossaryName} · ` : ""}
            {run.operation} · {run.format.toUpperCase()} · {run.status}
          </>
        }
      />
      <Box
        tagName="section"
        display="grid"
        spacing="1.5u"
        borderRadius="panel"
        border="standard"
        padding="2u"
      >
        <Row spacing="1u" wrap="wrap" constrainChildren={false} width="auto">
          <Badge variant="outline">{run.format.toUpperCase()}</Badge>
          <GlossaryRunStatusBadge status={run.status} />
        </Row>
        <Text>{run.errorMessage ?? run.sourceFilename ?? run.resultFilename ?? ""}</Text>
        <Row spacing="1u" wrap="wrap" constrainChildren={false} width="auto">
          {canExportDownload ? (
            <Button type="button" disabled={downloading} onClick={() => void download("result")}>
              <FormattedMessage {...messages.download} />
            </Button>
          ) : null}
          {canBackupDownload ? (
            <Button
              type="button"
              variant="outline"
              disabled={downloading}
              onClick={() => void download("backup")}
            >
              <FormattedMessage {...messages.backup} />
            </Button>
          ) : null}
        </Row>
        {failure.notice}
      </Box>
      <Box tagName="section" display="grid" spacing="1.5u">
        <Text weight="medium">
          <FormattedMessage {...messages.diagnostics} />
        </Text>
        {entries.length === 0 ? (
          <Text tone="subtle">
            <FormattedMessage {...messages.noDiagnostics} />
          </Text>
        ) : (
          <List variant="divided" frame="outline">
            {entries.map((entry) => (
              <ListItem key={entry.id}>
                <Rows spacing="0.5u">
                  <Row spacing="1u">
                    <Badge variant={entry.severity === "error" ? "destructive" : "warning"}>
                      {entry.severity}
                    </Badge>
                    <code className="text-xs text-muted-foreground">{entry.code}</code>
                  </Row>
                  <Text size="small">{entry.message}</Text>
                </Rows>
              </ListItem>
            ))}
          </List>
        )}
      </Box>
    </Box>
  );
}
