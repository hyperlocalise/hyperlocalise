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
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useIntl } from "react-intl";
import { toast } from "sonner";

import { WorkspaceCreateIssueDialog } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/issue-sheet/_components/workspace-create-issue-dialog";
import type { NewIssueStringLink } from "@/packages/queries/creating-queries/create-issue-dialog";
import { ContentEditorLinkedQueriesDialog } from "@/packages/content-editor/linking-queries/linked-queries-dialog";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { useRemovedRow } from "@/hooks/use-removed-row";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import type { GoSvcIssueSheetIssue } from "@/lib/go-svc/go-svc-client.types";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { useHarmoniaReads } from "@/lib/harmonia/harmonia-provider";
import { queryChange, sendQueryEdit, whenOnline } from "@/lib/harmonia/query-edits";
import { withSyncedFields } from "@/lib/harmonia/synced-query-fields";
import { useSyncedQueryList } from "@/lib/harmonia/use-synced-queries";

import { contentEditorLinkedIssuesDialogMessages as messages } from "@/packages/content-editor/linking-queries/linked-queries-dialog.messages";

type LinkCandidate = Pick<GoSvcIssueSheetIssue, "id" | "targetLocale" | "translationKeyId">;

const issueKey = (issue: { id: string }) => issue.id;

export type ContentEditorLinkedIssueSegmentContext = {
  segmentId: string;
  segmentKey: string;
  sourceText: string;
  translationKeyId: string | null;
  targetLocale: string;
  sourcePath: string;
  /** Tells the editor that opened the dialog about a new query. */
  onQueryCreated?: () => void;
};

export function ContentEditorLinkedIssuesDialog({
  open,
  onOpenChange,
  organizationSlug,
  projectId,
  segment,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  organizationSlug: string;
  projectId: string;
  segment: ContentEditorLinkedIssueSegmentContext | null;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const failure = useFailureNotice();
  const { client: goSvcClient } = useGoSvcClient();
  const reads = useHarmoniaReads();
  const [createOpen, setCreateOpen] = useState(false);
  const [linkPickerOpen, setLinkPickerOpen] = useState(false);
  const [linkSearch, setLinkSearch] = useState("");

  const translationKeyId = segment?.translationKeyId ?? null;
  const canManageLinks = Boolean(translationKeyId);

  const linkedQueryKey = useMemo(
    () => ["cat-linked-issues", organizationSlug, projectId, translationKeyId] as const,
    [organizationSlug, projectId, translationKeyId],
  );

  const linkedIssuesQuery = useQuery({
    queryKey: linkedQueryKey,
    enabled: open && Boolean(translationKeyId),
    queryFn: async () => {
      try {
        const body = await goSvcClient.issueSheet.list(organizationSlug, projectId, {
          translationKeyId: translationKeyId!,
          status: "all",
          sort: "updated_at",
          sortDir: "desc",
          limit: 50,
        });
        return body.issues;
      } catch (error) {
        throw new Error(goSvcErrorMessage(error, intl.formatMessage(messages.requestFailed)), {
          cause: error,
        });
      }
    },
  });

  const searchIssuesQuery = useQuery({
    queryKey: ["cat-linkable-issues", organizationSlug, projectId, linkSearch],
    enabled: open && linkPickerOpen && canManageLinks,
    queryFn: async () => {
      try {
        const body = await goSvcClient.issueSheet.list(organizationSlug, projectId, {
          status: "all",
          sort: "updated_at",
          sortDir: "desc",
          limit: 25,
          ...(linkSearch.trim() ? { search: linkSearch.trim() } : {}),
        });
        return body.issues;
      } catch (error) {
        throw new Error(goSvcErrorMessage(error, intl.formatMessage(messages.requestFailed)), {
          cause: error,
        });
      }
    },
  });

  const invalidateLinked = async () => {
    await queryClient.invalidateQueries({ queryKey: linkedQueryKey });
  };

  const newerQuery = useSyncedQueryList({
    projectId,
    enabled: open && Boolean(translationKeyId),
    onChange: () => void invalidateLinked(),
  });
  const linkedIssues = withSyncedFields(
    linkedIssuesQuery.data ?? [],
    newerQuery,
    linkedIssuesQuery.dataUpdatedAt,
  );

  const saveLink = async (
    issueId: string,
    change: Record<string, string | null>,
    failed: string,
  ) => {
    const intent = queryChange(issueId, change);
    if (intent && reads?.canEditQueries(projectId)) {
      // A refusal comes much later here, once the connection is back.
      await sendQueryEdit(reads, projectId, intent, (error) => toast.error(error.message));
      return;
    }
    await whenOnline();
    try {
      await goSvcClient.issueSheet.update(organizationSlug, projectId, issueId, change);
    } catch (error) {
      throw new Error(goSvcErrorMessage(error, failed), { cause: error });
    }
  };
  // Without this a change made offline would wait in the page, and be lost with it.
  const networkMode = reads ? "always" : "online";
  const done = useDoneMark();
  const unlinked = useRemovedRow(linkedIssues, issueKey, `${open}:${translationKeyId}`);

  const linkIssue = useMutation({
    networkMode,
    mutationFn: async ({ id: issueId, targetLocale, translationKeyId }: LinkCandidate) => {
      if (!segment?.translationKeyId) {
        throw new Error(intl.formatMessage(messages.linkingUnavailable));
      }
      // One that was just unlinked from this string, or was for all the languages of another one.
      const keepsLanguage =
        translationKeyId === segment.translationKeyId || (translationKeyId && !targetLocale);
      await saveLink(
        issueId,
        {
          translationKeyId: segment.translationKeyId,
          segmentId: segment.segmentId,
          sourcePath: segment.sourcePath,
          ...(keepsLanguage ? {} : { targetLocale: segment.targetLocale }),
          linkKind: "content_editor_segment",
        },
        intl.formatMessage(messages.linkFailed),
      );
    },
    onSuccess: async (_issue, { id: issueId }) => {
      setLinkPickerOpen(false);
      setLinkSearch("");
      await invalidateLinked();
      unlinked.clear();
      done.show(intl.formatMessage(messages.linked), issueId);
    },
    onMutate: failure.clear,
    onError: (error) => {
      // The list would cover the notice.
      setLinkPickerOpen(false);
      failure.show(intl.formatMessage(messages.linkFailed), error);
    },
  });

  const unlinkIssue = useMutation({
    networkMode,
    mutationFn: (issueId: string) =>
      saveLink(issueId, { translationKeyId: null }, intl.formatMessage(messages.unlinkFailed)),
    onSuccess: async (_issue, issueId) => {
      const issue = linkedIssues.find(({ id }) => id === issueId);
      if (issue) unlinked.remove(issue, intl.formatMessage(messages.unlinked), { canUndo: true });
      await invalidateLinked();
    },
    onMutate: failure.clear,
    onError: (error) => failure.show(intl.formatMessage(messages.unlinkFailed), error),
  });

  const linkedIds = new Set(linkedIssues.map((issue) => issue.id));
  const linkCandidates = (searchIssuesQuery.data ?? []).filter(
    (issue) => !linkedIds.has(issue.id) && issue.translationKeyId !== translationKeyId,
  );

  // Keep a stable identity so the create form does not reinitialize (and discard
  // in-progress edits) whenever this dialog rerenders.
  const createStringLink = useMemo<NewIssueStringLink | null>(() => {
    if (!segment) {
      return null;
    }

    return {
      translationKeyId: segment.translationKeyId ?? undefined,
      segmentId: segment.segmentId,
      sourcePath: segment.sourcePath,
      targetLocale: segment.targetLocale,
      defaultTitle: intl.formatMessage(messages.defaultTitle, { key: segment.segmentKey }),
      // Source material the create dialog quotes below the applied template's description
      // skeleton, not the literal description — the only place source survives for segments
      // without a translationKeyId once a template takes over the description.
      defaultDescription: segment.sourceText,
    };
  }, [intl, segment]);

  const issueDetailHref = (issueId: string) =>
    `/org/${organizationSlug}/projects/${encodeURIComponent(projectId)}/issue-sheet/${encodeURIComponent(issueId)}`;

  return (
    <>
      <ContentEditorLinkedQueriesDialog
        open={open}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) failure.clear();
          onOpenChange(nextOpen);
        }}
        failure={failure.notice}
        canLink={canManageLinks}
        queries={unlinked.rows}
        isLoading={linkedIssuesQuery.isLoading}
        failed={linkedIssuesQuery.isError}
        onRetry={() => void linkedIssuesQuery.refetch()}
        queryHref={issueDetailHref}
        isUnlinked={(issueId) => Boolean(unlinked.markAt(issueId))}
        markOf={(issueId) => unlinked.markAt(issueId) ?? done.markAt(issueId)}
        onCreate={segment ? () => setCreateOpen(true) : undefined}
        onLink={(issueId) => {
          // A query that was just unlinked can be linked again.
          const issue = [...unlinked.rows, ...linkCandidates].find(({ id }) => id === issueId);
          if (issue) linkIssue.mutate(issue);
        }}
        isLinking={linkIssue.isPending}
        onUnlink={(issueId) => unlinkIssue.mutate(issueId)}
        unlinkingId={unlinkIssue.isPending ? unlinkIssue.variables : undefined}
        picker={{
          open: linkPickerOpen,
          onOpenChange: setLinkPickerOpen,
          search: linkSearch,
          onSearchChange: setLinkSearch,
          queries: linkCandidates,
          isLoading: searchIssuesQuery.isLoading,
          failed: searchIssuesQuery.isError,
          onRetry: () => void searchIssuesQuery.refetch(),
        }}
      />

      {createStringLink ? (
        <WorkspaceCreateIssueDialog
          open={createOpen}
          onOpenChange={setCreateOpen}
          organizationSlug={organizationSlug}
          projectId={projectId}
          stringLink={createStringLink}
          // CAT's fixed default, independent of the project's configured default template. Still
          // swappable or removable in the dialog before creating.
          initialTemplateKey="tpl_context_request"
          onCreated={async (issue) => {
            segment?.onQueryCreated?.();
            await invalidateLinked();
            done.show(intl.formatMessage(doneMarkMessages.added), issue.id);
          }}
        />
      ) : null}
    </>
  );
}
