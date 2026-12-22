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
import { useId, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { DownloadSimpleIcon, FileTextIcon, PencilSimpleIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";
import { toast } from "sonner";

import { MarkdownPreview } from "@/components/markdown-editor/markdown-editor";
import { LocaleNameList } from "@/components/locale-name/locale-name";
import { Badge } from "@/components/ui/badge";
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
import { Title, TypographyH1, TypographyP } from "@/components/ui/typography";
import { buildOrganizationPath, buildProjectPath } from "@/components/app-shell/navigation-config";
import {
  guidelineDocumentLocales,
  type GuidelineDocument,
} from "@/lib/go-svc/go-svc-guidelines-api";
import { saveGoSvcDownload } from "@/lib/go-svc/save-go-svc-download";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";

import { GuidelineDocumentAssignments } from "./guideline-document-assignments";
import { guidelineDocumentDetailMessages as messages } from "./guideline-document-detail-content.messages";
import {
  guidelineDocumentsQueryKey,
  guidelineDocumentDisplayStatus,
  guidelineDocumentsRefetchInterval,
} from "./guideline-documents-section";
import { GuidelineTextDocumentDialog } from "./guideline-text-document-dialog";

function StatusBadge({ status }: { status: GuidelineDocument["status"] }) {
  if (status === "ready") {
    return (
      <Badge variant="outline">
        <FormattedMessage {...messages.ready} />
      </Badge>
    );
  }
  if (status === "failed") {
    return (
      <Badge variant="destructive">
        <FormattedMessage {...messages.failed} />
      </Badge>
    );
  }
  return (
    <Badge variant="secondary">
      <FormattedMessage {...messages.processing} />
    </Badge>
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
    mutationFn: (mandatory: boolean) =>
      client.guidelines.updateDocument(organizationSlug, documentId, { mandatory }, projectId),
    onError: () => toast.error(intl.formatMessage(messages.updateFailed)),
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
      <div className="mx-auto flex w-full max-w-4xl flex-col gap-4">
        <Skeleton height={8} width={48} />
        <Skeleton height={32} width="full" />
      </div>
    );
  }

  const document = documentQuery.data;
  if (documentQuery.isError || !document) {
    return (
      <div className="mx-auto flex w-full max-w-4xl items-center justify-between gap-3 rounded-xl border border-border px-4 py-3 text-sm text-muted-foreground">
        <FormattedMessage {...messages.loadFailed} />
        <Button type="button" variant="outline" size="sm" onClick={() => void refetchDocument()}>
          <FormattedMessage {...messages.retry} />
        </Button>
      </div>
    );
  }
  const isText = document.contentType.startsWith("text/");
  const preview = (document.content ?? "").trim();
  const mandatory = updateMandatory.isPending
    ? (updateMandatory.variables ?? document.mandatory)
    : document.mandatory;

  const runDownload = async () => {
    setDownloading(true);
    try {
      const file = await client.guidelines.downloadDocument(
        organizationSlug,
        documentId,
        projectId,
      );
      saveGoSvcDownload(file, document.filename || "guideline");
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : intl.formatMessage(messages.downloadFailed),
      );
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div
      data-testid="page-guideline-document"
      className="mx-auto flex w-full max-w-4xl flex-col gap-6"
    >
      <div>
        <Button
          type="button"
          nativeButton={false}
          variant="ghost"
          size="sm"
          render={<Link href={backHref} />}
        >
          <FormattedMessage {...messages.backToGuideline} />
        </Button>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <TypographyH1>{document.title}</TypographyH1>
          <StatusBadge status={guidelineDocumentDisplayStatus(document)} />
        </div>
        <TypographyP tone="subtle">
          {document.filename} ·{" "}
          <LocaleNameList
            locales={guidelineDocumentLocales(document)}
            empty={intl.formatMessage(messages.allLocales)}
          />{" "}
          ·{" "}
          {(document.isGlobal ?? false)
            ? intl.formatMessage(messages.allProjects)
            : intl.formatMessage(messages.selectedProjects)}{" "}
          ·{" "}
          <FormattedMessage {...messages.characters} values={{ count: document.characterCount }} />
        </TypographyP>
      </div>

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

      <Rows tagName="section" spacing="1.5u">
        <Title tagName="h2" typographyRole="card-title" weight="medium" tone="content">
          <FormattedMessage {...messages.contentTitle} />
        </Title>
        {preview ? (
          <Box borderRadius="panel" border="standard" paddingX="2u" paddingY="1.5u">
            <MarkdownPreview chrome="minimal" value={document.content ?? ""} />
          </Box>
        ) : isText ? (
          <Empty className="border border-dashed border-border">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <FileTextIcon />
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
    </div>
  );
}
