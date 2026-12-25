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
import { GuidelineIcon } from "@/components/ui/app-icons";
import { PageHeader } from "@/components/ui/page-header";
import { useId, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { DownloadSimpleIcon, PencilSimpleIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { useFailureNotice } from "@/components/ui/failure-notice";
import { LoadError } from "@/components/ui/load-error";
import { MarkdownPreview } from "@/packages/documents/editing-markdown/markdown-content";
import { StatusBadge } from "@/components/ui/status-badge";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Title, TypographyP } from "@/components/ui/typography";
import { LanguageList } from "@/components/ui/language";
import { buildOrganizationPath, buildProjectPath } from "@/components/app-shell/navigation-config";
import {
  guidelineDocumentLocales,
  type GuidelineDocument,
} from "@/lib/go-svc/go-svc-guidelines-api";
import { saveGoSvcDownload } from "@/lib/go-svc/save-go-svc-download";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";

import { GuidelineDocumentAssignments } from "./guideline-document-assignments";
import { guidelineDocumentDetailMessages as messages } from "./guideline-document-detail-content.messages";
import {
  guidelineDocumentsQueryKey,
  guidelineDocumentDisplayStatus,
  guidelineDocumentsRefetchInterval,
} from "./guideline-documents";
import { GuidelineSourcePanel } from "./guideline-source-panel";
import { GuidelineTextDocumentDialog } from "./guideline-text-document-dialog";

function GuidelineStatusBadge({ status }: { status: GuidelineDocument["status"] }) {
  if (status === "ready") {
    return (
      <StatusBadge status="done">
        <FormattedMessage {...messages.ready} />
      </StatusBadge>
    );
  }
  if (status === "failed") {
    return (
      <StatusBadge status="failed">
        <FormattedMessage {...messages.failed} />
      </StatusBadge>
    );
  }
  return (
    <StatusBadge status="running">
      <FormattedMessage {...messages.processing} />
    </StatusBadge>
  );
}

/**
 * Dedicated page for a single guideline document: metadata, content
 * preview, and (for org-wide documents) project assignments.
 */
export function GuidelineDocumentDetailContent({
  organizationSlug,
  projectId,
  documentId,
  canUpdate,
}: {
  organizationSlug: string;
  projectId?: string;
  documentId: string;
  canUpdate: boolean;
}) {
  // Project pages are readonly; project scope is managed on the org detail page.
  const canEdit = projectId ? false : canUpdate;
  const intl = useIntl();
  const queryClient = useQueryClient();
  const { client, loading } = useGoSvcClient();
  const switchId = useId();
  const [editing, setEditing] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const failure = useFailureNotice();

  const backHref = projectId
    ? buildProjectPath(organizationSlug, projectId, "knowledge")
    : buildOrganizationPath(organizationSlug, "knowledge");

  const documentQuery = useQuery({
    queryKey: ["guideline-document", organizationSlug, projectId, documentId],
    enabled: !loading,
    queryFn: ({ signal }) =>
      client.guidelines.getDocument(organizationSlug, documentId, projectId, { signal }),
    refetchInterval: ({ state }) =>
      guidelineDocumentsRefetchInterval(state.data ? [state.data] : undefined),
  });
  const refetchDocument = documentQuery.refetch;

  const updateMandatory = useMutation({
    onMutate: failure.clear,
    mutationFn: (mandatory: boolean) =>
      client.guidelines.updateDocument(organizationSlug, documentId, { mandatory }, projectId),
    onError: (error) =>
      failure.show(intl.formatMessage(messages.updateFailed), goSvcErrorMessage(error, "")),
    onSettled: () => {
      void queryClient.invalidateQueries({
        queryKey: ["guideline-document", organizationSlug, projectId, documentId],
      });
      void queryClient.invalidateQueries({
        queryKey: guidelineDocumentsQueryKey(organizationSlug, projectId),
      });
    },
  });

  if (loading || documentQuery.isPending) {
    return (
      <Box
        display="flex"
        centered
        width="full"
        maxWidth="detail"
        flexDirection="column"
        spacing="2u"
      >
        <Skeleton height={8} width={48} />
        <Skeleton height={32} width="full" />
      </Box>
    );
  }

  const document = documentQuery.data;
  if (documentQuery.isError || !document) {
    return (
      <Box centered width="full" maxWidth="detail">
        <LoadError
          title={<FormattedMessage {...messages.loadFailed} />}
          onRetry={() => void refetchDocument()}
        />
      </Box>
    );
  }
  const isText = document.contentType.startsWith("text/");
  const preview = (document.content ?? "").trim();
  const mandatory = updateMandatory.isPending
    ? (updateMandatory.variables ?? document.mandatory)
    : document.mandatory;

  const runDownload = async () => {
    setDownloading(true);
    failure.clear();
    try {
      const file = await client.guidelines.downloadDocument(
        organizationSlug,
        documentId,
        projectId,
      );
      saveGoSvcDownload(file, document.filename || "guideline");
    } catch (error) {
      failure.show(intl.formatMessage(messages.downloadFailed), goSvcErrorMessage(error, ""));
    } finally {
      setDownloading(false);
    }
  };

  return (
    <Box
      data-testid="page-guideline-document"
      display="flex"
      centered
      width="full"
      maxWidth="detail"
      flexDirection="column"
      spacing="3u"
    >
      <PageHeader
        titleVisibility="visible"
        back={{
          label: <FormattedMessage {...messages.backToGuideline} />,
          link: <Link href={backHref} />,
        }}
        title={document.title}
        badge={<GuidelineStatusBadge status={guidelineDocumentDisplayStatus(document)} />}
        description={
          <>
            {/* The file of a linked page is ours: people know the page, which is below. */}
            {document.source ? null : <>{document.filename} · </>}
            <LanguageList
              locales={guidelineDocumentLocales(document)}
              empty={intl.formatMessage(messages.allLocales)}
            />{" "}
            ·{" "}
            {(document.isGlobal ?? false)
              ? intl.formatMessage(messages.allProjects)
              : intl.formatMessage(messages.selectedProjects)}{" "}
            ·{" "}
            <FormattedMessage
              {...messages.characters}
              values={{ count: document.characterCount }}
            />
          </>
        }
      />

      <Rows spacing="1.5u">
        <Row spacing="1.5u" alignY="center" wrap="wrap" constrainChildren={false}>
          {canEdit ? (
            <label
              htmlFor={switchId}
              className="flex items-center gap-2 text-sm text-muted-foreground"
            >
              <Switch
                id={switchId}
                size="sm"
                checked={mandatory}
                disabled={updateMandatory.isPending || document.status === "failed"}
                onCheckedChange={(checked) => updateMandatory.mutate(checked)}
              />
              <FormattedMessage {...messages.mandatory} />
            </label>
          ) : null}
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={downloading}
            onClick={() => void runDownload()}
          >
            <DownloadSimpleIcon data-icon="inline-start" />
            <FormattedMessage {...messages.download} />
          </Button>
          {canEdit ? (
            <Button type="button" variant="outline" size="sm" onClick={() => setEditing(true)}>
              <PencilSimpleIcon data-icon="inline-start" />
              <FormattedMessage {...messages.edit} />
            </Button>
          ) : null}
        </Row>
        {failure.notice}
      </Rows>

      {document.source ? (
        <GuidelineSourcePanel
          organizationSlug={organizationSlug}
          document={document}
          source={document.source}
          canUpdate={canEdit}
        />
      ) : null}

      <Rows tagName="section" spacing="1.5u">
        <Title tagName="h2" typographyRole="card-title" tone="content">
          <FormattedMessage {...messages.contentTitle} />
        </Title>
        {preview ? (
          <Box borderRadius="panel" border="standard" paddingX="2u" paddingY="1.5u">
            <MarkdownPreview variant="minimal" value={document.content ?? ""} />
          </Box>
        ) : isText ? (
          <Empty frame="dashed">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <GuidelineIcon />
              </EmptyMedia>
              <EmptyTitle>
                <FormattedMessage {...messages.emptyContentTitle} />
              </EmptyTitle>
              <EmptyDescription>
                <FormattedMessage {...messages.emptyContentDescription} />
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <TypographyP size="small" tone="subtle">
            <FormattedMessage {...messages.binaryContentNotice} />
          </TypographyP>
        )}
      </Rows>

      {document.projectId == null ? (
        <GuidelineDocumentAssignments
          organizationSlug={organizationSlug}
          documentId={document.id}
          canUpdate={canEdit}
        />
      ) : null}

      {canEdit ? (
        <GuidelineTextDocumentDialog
          open={editing}
          onOpenChange={setEditing}
          organizationSlug={organizationSlug}
          projectId={projectId}
          document={editing ? document : null}
          onSaved={() => {
            void refetchDocument();
          }}
        />
      ) : null}
    </Box>
  );
}
