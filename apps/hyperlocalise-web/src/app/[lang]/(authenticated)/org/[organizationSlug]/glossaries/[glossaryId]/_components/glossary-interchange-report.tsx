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
import { useFailureNotice } from "@/components/ui/failure-notice";
import { PageHeader } from "@/components/ui/page-header";
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Skeleton } from "@/components/ui/skeleton";
import { Text } from "@/components/ui/typography";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-client";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { List, ListItem } from "@/components/ui/list";
import { Rows } from "@/components/ui/layout/rows";

import { GlossaryImportReview } from "./glossary-import-review";
import { glossaryInterchangeHistoryMessages as messages } from "./glossary-interchange-history.messages";
import { formatGlossaryInterchangeRunName } from "./glossary-interchange-run-name";

function shouldRetryReport(error: unknown): boolean {
  if (!(error instanceof GoSvcClientError)) return false;
  return (
    error.code === "network_error" ||
    error.status === 408 ||
    error.status === 429 ||
    (error.status !== null && error.status >= 500)
  );
}

export function GlossaryInterchangeReport({
  organizationSlug,
  glossaryId,
  runId,
}: {
  organizationSlug: string;
  glossaryId: string;
  runId: string;
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const { client, loading } = useGoSvcClient();
  const queryClient = useQueryClient();
  const [downloadPending, setDownloadPending] = useState(false);
  const reportQuery = useQuery({
    queryKey: ["glossary-interchange-report", organizationSlug, glossaryId, runId],
    enabled: !loading,
    queryFn: ({ signal }) =>
      client.glossary.report(organizationSlug, glossaryId, runId, { signal }),
    retry: (failureCount, error) => failureCount < 3 && shouldRetryReport(error),
    refetchInterval: (current) => {
      if (current.state.status === "error") {
        return shouldRetryReport(current.state.error) ? 3000 : false;
      }
      const status = current.state.data?.report.status;
      return !status || !["completed", "failed"].includes(status) ? 3000 : false;
    },
  });
  const run = reportQuery.data?.report;
  useEffect(() => {
    if (run?.operation === "import" && run.mode !== "preview" && run.status === "completed") {
      void queryClient.invalidateQueries({
        queryKey: ["glossary-concepts-page", organizationSlug, glossaryId],
      });
    }
  }, [glossaryId, organizationSlug, queryClient, run?.mode, run?.operation, run?.status]);
  const glossaryQuery = useQuery({
    queryKey: ["glossary", organizationSlug, glossaryId],
    enabled: !loading,
    queryFn: () => client.glossary.get(organizationSlug, glossaryId),
  });
  const runName = run ? formatGlossaryInterchangeRunName(run, intl) : undefined;

  const download = async (backup = false) => {
    if (!run) return;
    setDownloadPending(true);
    failure.clear();
    try {
      const file = backup
        ? await client.glossary.importBackup(organizationSlug, glossaryId, runId)
        : await (async () => {
            const signed = await client.glossary.downloadUrl(organizationSlug, glossaryId, runId);
            const response = await fetch(signed.url);
            if (!response.ok) throw new Error("download failed");
            return {
              blob: await response.blob(),
              filename: signed.filename ?? run.resultFilename ?? `glossary.${run.format}`,
            };
          })();
      const url = URL.createObjectURL(file.blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = file.filename ?? `glossary.${run.format}`;
      anchor.click();
      URL.revokeObjectURL(url);
    } catch {
      failure.show(intl.formatMessage(messages.downloadFailed));
    } finally {
      setDownloadPending(false);
    }
  };

  if (loading || reportQuery.isPending)
    return (
      <Box
        tagName="main"
        centered
        width="full"
        maxWidth="wide"
        display="grid"
        spacing="2u"
        paddingY="4u"
      >
        <Skeleton height={10} width={64} />
        <Skeleton height={64} width="full" />
      </Box>
    );
  if (reportQuery.isError || !run)
    return (
      <Box
        tagName="main"
        centered
        width="full"
        maxWidth="article"
        display="grid"
        spacing="2u"
        paddingY="6u"
      >
        <Alert variant="destructive">
          <AlertTitle>
            <FormattedMessage {...messages.error} />
          </AlertTitle>
          <AlertDescription />
        </Alert>
        <Button
          variant="outline"
          render={<OrgNavLink href={`/org/${organizationSlug}/glossaries/${glossaryId}/imports`} />}
        >
          <FormattedMessage {...messages.backToHistory} />
        </Button>
      </Box>
    );

  if (run.operation === "import" && run.mode === "preview")
    return (
      <GlossaryImportReview
        organizationSlug={organizationSlug}
        glossaryId={glossaryId}
        glossaryName={glossaryQuery.data?.glossary.name}
        run={run}
      />
    );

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
          link: <OrgNavLink href={`/org/${organizationSlug}/glossaries/${glossaryId}/imports`} />,
        }}
        title={runName}
        description={
          <>
            {glossaryQuery.data?.glossary.name ? `${glossaryQuery.data.glossary.name} · ` : ""}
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
          <Badge
            variant={
              run.status === "failed"
                ? "destructive"
                : run.status === "completed"
                  ? "success"
                  : "secondary"
            }
          >
            {run.status}
          </Badge>
        </Row>
        <Text>{run.errorMessage ?? run.sourceFilename ?? run.resultFilename ?? ""}</Text>
        <Row spacing="1u" wrap="wrap" constrainChildren={false} width="auto">
          {canExportDownload ? (
            <Button type="button" disabled={downloadPending} onClick={() => download()}>
              <FormattedMessage {...messages.download} />
            </Button>
          ) : null}
          {canBackupDownload ? (
            <Button
              type="button"
              variant="outline"
              disabled={downloadPending}
              onClick={() => download(true)}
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
        {reportQuery.data.entries.length === 0 ? (
          <Text tone="subtle">
            <FormattedMessage {...messages.noDiagnostics} />
          </Text>
        ) : (
          <List variant="divided" frame="outline">
            {reportQuery.data.entries.map((entry) => (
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
