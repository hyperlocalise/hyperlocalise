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
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";

import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Skeleton } from "@/components/ui/skeleton";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-client";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { GlossaryImportReview } from "@/packages/glossaries/exchanging-terms/glossary-import-review";
import { glossaryImportMessages } from "@/packages/glossaries/exchanging-terms/glossary-import.messages";
import { GlossaryRunReport } from "@/packages/glossaries/exchanging-terms/glossary-run-report";
import { glossaryRunMessages as messages } from "@/packages/glossaries/exchanging-terms/glossary-runs.messages";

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
  const router = useRouter();
  const { client, loading } = useGoSvcClient();
  const queryClient = useQueryClient();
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
  const glossaryName = glossaryQuery.data?.glossary.name;
  const glossaryHref = `/org/${organizationSlug}/glossaries/${glossaryId}`;
  const importsHref = `${glossaryHref}/imports`;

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
        <Button variant="outline" render={<OrgNavLink href={importsHref} />}>
          <FormattedMessage {...messages.backToHistory} />
        </Button>
      </Box>
    );

  if (run.operation === "import" && run.mode === "preview")
    return (
      <GlossaryImportReview
        run={run}
        glossaryName={glossaryName}
        backLink={<OrgNavLink href={glossaryHref} />}
        newImportLink={<OrgNavLink href={`${importsHref}/new`} />}
        renderRunLink={(committedId, props) => (
          <OrgNavLink href={`${importsHref}/${committedId}`} {...props} />
        )}
        onCommit={async () => {
          try {
            const { reportId } = await client.glossary.importCommit(
              organizationSlug,
              glossaryId,
              run.id,
            );
            router.push(`${importsHref}/${encodeURIComponent(reportId)}`);
          } catch (error) {
            const fallback = intl.formatMessage(glossaryImportMessages.commitFailed);
            throw new Error(goSvcErrorMessage(error, fallback));
          }
        }}
      />
    );

  const download = async (kind: "result" | "backup") => {
    const fallbackName = `glossary.${run.format}`;
    if (kind === "backup") {
      const backup = await client.glossary.importBackup(organizationSlug, glossaryId, runId);
      saveFile(backup.blob, backup.filename ?? fallbackName);
      return;
    }
    const signed = await client.glossary.downloadUrl(organizationSlug, glossaryId, runId);
    const response = await fetch(signed.url);
    if (!response.ok) throw new Error("download failed");
    saveFile(await response.blob(), signed.filename ?? run.resultFilename ?? fallbackName);
  };

  return (
    <GlossaryRunReport
      run={run}
      entries={reportQuery.data.entries}
      glossaryName={glossaryName}
      backLink={<OrgNavLink href={importsHref} />}
      onDownload={download}
    />
  );
}

function saveFile(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}
