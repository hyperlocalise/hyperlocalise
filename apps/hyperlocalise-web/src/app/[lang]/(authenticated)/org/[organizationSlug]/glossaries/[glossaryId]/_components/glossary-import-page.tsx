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
import { useActiveTmsProvider } from "../../../_hooks/use-active-tms-provider";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { observer } from "mobx-react-lite";
import { FormattedMessage, useIntl } from "react-intl";

import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { Box } from "@/components/ui/layout/box";
import { LoadError } from "@/components/ui/load-error";
import { Skeleton } from "@/components/ui/skeleton";
import { fetchReportingSent, type SentBytes } from "@/lib/file-storage/fetch-reporting-sent";
import { useFileProgress } from "@/hooks/use-file-progress";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import type { GlossaryFileFormat } from "@/packages/glossaries/exchanging-terms/glossary-exchange";
import { GlossaryImportForm } from "@/packages/glossaries/exchanging-terms/glossary-import-form";
import { GlossaryImportStore } from "@/packages/glossaries/exchanging-terms/glossary-import-store";
import { glossaryImportMessages as messages } from "@/packages/glossaries/exchanging-terms/glossary-import.messages";

import { glossaryDetailPageContentMessages as detailMessages } from "./glossary-detail-page-content.messages";
import { useGlossary } from "./use-glossary";

type GlossaryImportPageProps = {
  organizationSlug: string;
  glossaryId: string;
  canManageGlossaries: boolean;
};

export function GlossaryImportPage(props: GlossaryImportPageProps) {
  // Another glossary starts with new choices.
  return <GlossaryImport key={`${props.organizationSlug}/${props.glossaryId}`} {...props} />;
}

const GlossaryImport = observer(function GlossaryImport({
  organizationSlug,
  glossaryId,
  canManageGlossaries,
}: GlossaryImportPageProps) {
  const intl = useIntl();
  const router = useRouter();
  const [store] = useState(() => new GlossaryImportStore());
  const { client, loading } = useGoSvcClient();
  const { glossaryQuery, glossary, canManage } = useGlossary({
    organizationSlug,
    glossaryId,
    canManageGlossaries,
  });
  const glossaryHref = `/org/${organizationSlug}/glossaries/${glossaryId}`;

  const conceptCountQuery = useQuery({
    queryKey: ["glossary-concepts-page", organizationSlug, glossaryId, "count"],
    enabled: !loading && canManage,
    queryFn: async () =>
      (await client.glossary.concepts.page(organizationSlug, glossaryId, { limit: 1 })) as {
        total?: number;
      },
  });

  const tmsQuery = useQuery({
    queryKey: ["tms-glossaries", organizationSlug],
    enabled: !loading && canManage && store.source === "tms",
    queryFn: ({ signal }) => client.glossary.tmsGlossaries(organizationSlug, { signal }),
    retry: false,
  });

  const offersTms = Boolean(useActiveTmsProvider(organizationSlug).data);

  const { progress, track } = useFileProgress<"file">();
  const upload = async (file: File, format: GlossaryFileFormat, onSent: SentBytes) => {
    try {
      const { reportId, upload } = await client.glossary.importUpload(
        organizationSlug,
        glossaryId,
        {
          format,
          sourceFilename: file.name,
          contentType: file.type || "application/octet-stream",
          byteSize: file.size,
        },
      );
      const headers = new Headers();
      for (const [name, values] of Object.entries(upload.headers)) {
        headers.set(name, values.join(","));
      }
      const response = await fetchReportingSent(onSent)(upload.url, {
        method: upload.method,
        headers,
        body: file,
      });
      if (!response.ok) throw new Error(intl.formatMessage(messages.uploadFailed));
      const inspection = await client.glossary.importInspect(
        organizationSlug,
        glossaryId,
        reportId,
      );
      return { reportId, inspection };
    } catch (error) {
      throw new Error(goSvcErrorMessage(error, intl.formatMessage(messages.uploadFailed)));
    }
  };

  const startPreview = async () => {
    if (store.source === "tms") {
      const connection = tmsQuery.data?.connection;
      if (!connection || !store.tmsGlossaryId) {
        throw new Error(intl.formatMessage(messages.previewFailed));
      }
      return client.glossary.importFromTms(organizationSlug, glossaryId, {
        credentialId: connection.credentialId,
        externalId: store.tmsGlossaryId,
        ...store.previewOptions,
      });
    }
    if (!store.upload) throw new Error(intl.formatMessage(messages.previewFailed));
    return client.glossary.importFinalize(organizationSlug, glossaryId, {
      reportId: store.upload.reportId,
      strictLocale: true,
      localeMapping: {},
      columnMapping: store.columnMapping,
      ...store.previewOptions,
    });
  };

  if (glossaryQuery.isPending) {
    return (
      <Box
        tagName="main"
        centered
        width="full"
        maxWidth="article"
        display="grid"
        spacing="2u"
        paddingY="4u"
        aria-busy="true"
      >
        <Skeleton height={10} width={64} />
        <Skeleton height={64} width="full" />
      </Box>
    );
  }
  if (!glossary) {
    return (
      <Box tagName="main" centered width="full" maxWidth="article" paddingY="4u">
        <LoadError
          title={<FormattedMessage {...detailMessages.loadGlossaryFailed} />}
          description={glossaryQuery.error?.message}
          onRetry={() => void glossaryQuery.refetch()}
          retrying={glossaryQuery.isFetching}
        />
      </Box>
    );
  }

  const tms = tmsQuery.data;
  return (
    <GlossaryImportForm
      store={store}
      glossaryName={glossary.name}
      conceptCount={conceptCountQuery.data?.total ?? 0}
      backLink={<OrgNavLink href={glossaryHref} />}
      canManage={canManage}
      offersTms={offersTms}
      tmsGlossaries={
        tms && { provider: tms.connection?.displayName ?? null, glossaries: tms.glossaries }
      }
      tmsLoadError={
        tmsQuery.isError
          ? goSvcErrorMessage(tmsQuery.error, intl.formatMessage(messages.tmsLoadFailed))
          : undefined
      }
      onRetryTms={() => void tmsQuery.refetch()}
      uploadProgress={progress.get("file")}
      onUpload={(file, format) => track("file", (onSent) => upload(file, format, onSent))}
      onPreview={async () => {
        try {
          const { reportId } = await startPreview();
          router.push(`${glossaryHref}/imports/${encodeURIComponent(reportId)}`);
        } catch (error) {
          throw new Error(goSvcErrorMessage(error, intl.formatMessage(messages.previewFailed)));
        }
      }}
    />
  );
});
