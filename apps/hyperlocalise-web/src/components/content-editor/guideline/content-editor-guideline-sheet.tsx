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
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";

import { buildProjectPath } from "@/components/app-shell/navigation-config";
import type { GoSvcClient } from "@/lib/go-svc/go-svc-client";
import { guidelineDocumentLocales } from "@/lib/go-svc/go-svc-guidelines-api";
import {
  GuidelineSheet,
  GuidelineText,
} from "@/packages/content-editor/reading-guidelines/guideline-sheet";

import { useContentEditorGuidance } from "./use-content-editor-guidance";

/** The guidelines of the project that is open in the editor. */
export function ContentEditorGuidelineSheet({
  organizationSlug,
  projectId,
  open,
  onOpenChange,
  canWriteProjects = false,
  canManageGuidelines = false,
  client,
}: {
  organizationSlug: string;
  projectId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  canWriteProjects?: boolean;
  /** The Guideline pages are closed to people who do not manage guidelines. */
  canManageGuidelines?: boolean;
  client?: GoSvcClient;
}) {
  const guidance = useContentEditorGuidance({
    organizationSlug,
    projectId,
    open,
    withDocuments: true,
    client,
  });
  const { styleGuide, documents } = guidance;
  // Someone here only through a task cannot open the project's own pages.
  const canOpenProjectPages = !guidance.taskScoped;
  const canOpenGuidelinePages = canManageGuidelines && canOpenProjectPages;
  const canEditStyleGuide = canWriteProjects && canOpenProjectPages && styleGuide.isNative;
  const pathTo = (page: string) => buildProjectPath(organizationSlug, projectId, page);

  return (
    <GuidelineSheet
      open={open}
      onOpenChange={onOpenChange}
      isRefreshing={guidance.isFetching}
      styleGuide={styleGuide}
      documents={{
        ...documents,
        items: documents.items.map((document) => ({
          id: document.id,
          title: document.title,
          locales: guidelineDocumentLocales(document),
          mandatory: Boolean(document.mandatory),
          status: document.status,
          source: document.source ?? null,
        })),
      }}
      styleGuideLink={canEditStyleGuide ? <Link href={pathTo("settings")} /> : undefined}
      guidelinesLink={canOpenGuidelinePages ? <Link href={pathTo("knowledge")} /> : undefined}
      renderDocumentLink={
        canOpenGuidelinePages
          ? (documentId, link) => (
              <Link href={pathTo(`knowledge/${encodeURIComponent(documentId)}`)} {...link} />
            )
          : undefined
      }
      renderDocumentText={(documentId, { isOpen }) => (
        <DocumentText
          queryKey={["guideline-sheet-document", organizationSlug, projectId, documentId]}
          enabled={guidance.enabled && isOpen}
          load={(signal) => guidance.loadDocument(documentId, signal)}
        />
      )}
    />
  );
}

function DocumentText({
  queryKey,
  enabled,
  load,
}: {
  queryKey: readonly string[];
  enabled: boolean;
  load: (signal: AbortSignal) => Promise<string>;
}) {
  const query = useQuery({ queryKey, enabled, queryFn: ({ signal }) => load(signal) });
  return (
    <GuidelineText
      state={{
        content: query.data,
        isPending: query.isPending,
        isError: query.isLoadingError,
        refetch: () => void query.refetch(),
      }}
    />
  );
}
