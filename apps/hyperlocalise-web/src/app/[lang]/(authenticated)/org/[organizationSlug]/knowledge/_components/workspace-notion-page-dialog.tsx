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
import { OrgNavLink } from "@/components/app-shell/org-nav-link";

import { useNotionPages } from "@/hooks/use-notion-pages";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-request";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { guidelineDocumentPath } from "@/lib/notifications/guideline-document-path";
import { isGuidelineSourceErrorCode } from "@/packages/guidelines/linking-notion-pages/guideline-source";
import {
  NotionPageDialog,
  type NotionPageProblem,
} from "@/packages/guidelines/linking-notion-pages/notion-page-dialog";

function errorCode(error: unknown): string | null {
  return error instanceof GoSvcClientError ? error.code : null;
}

function notionPageProblem(error: unknown): NotionPageProblem {
  const code = errorCode(error);
  if (isGuidelineSourceErrorCode(code)) return { kind: "unreadable", code };
  if (code === "guideline_source_already_linked") {
    const { documentId, title } = (error as GoSvcClientError).details as {
      documentId: string;
      title: string;
    };
    return { kind: "already-linked", guidelineId: documentId, title };
  }
  if (code === "guideline_source_unavailable") return { kind: "other" };
  return { kind: "other", reason: goSvcErrorMessage(error, "") };
}

type WorkspaceNotionPageDialogProps = {
  onOpenChange: (open: boolean) => void;
  organizationSlug: string;
  /** Where the new guidelines apply, from the upload page. */
  locales: string[];
  isGlobal: boolean;
  /** The guidelines that were made. Called once, when the dialog is done. */
  onLinked: (guidelineIds: string[]) => void;
};

/** `NotionPageDialog` with the pages of the workspace's Notion connection. */
export function WorkspaceNotionPageDialog({
  open,
  ...props
}: WorkspaceNotionPageDialogProps & { open: boolean }) {
  // Mounted while open, so each time starts with nothing chosen.
  return open ? <OpenNotionPageDialog {...props} /> : null;
}

function OpenNotionPageDialog({
  onOpenChange,
  organizationSlug,
  locales,
  isGlobal,
  onLinked,
}: WorkspaceNotionPageDialogProps) {
  const { client } = useGoSvcClient();
  const notionPages = useNotionPages({ organizationSlug, kind: "page" });

  return (
    <NotionPageDialog
      {...notionPages}
      renderGuidelineLink={({ guidelineId, ...link }) => (
        <OrgNavLink href={guidelineDocumentPath(organizationSlug, guidelineId)} {...link} />
      )}
      onAdd={async (pageId) => {
        try {
          const { document, subpages } = await client.guidelines.linkDocument(organizationSlug, {
            provider: "notion",
            externalId: pageId,
            locales,
            isGlobal,
          });
          return { guidelineId: document.id, subpages };
        } catch (error) {
          return { problem: notionPageProblem(error) };
        }
      }}
      onClose={(guidelineIds) => {
        onOpenChange(false);
        if (guidelineIds.length > 0) onLinked(guidelineIds);
      }}
    />
  );
}
