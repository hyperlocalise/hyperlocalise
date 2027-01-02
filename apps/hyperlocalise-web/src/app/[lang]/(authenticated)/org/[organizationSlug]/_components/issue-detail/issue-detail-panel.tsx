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
import { HereToo } from "@/components/ui/here-too";
import { useItemPeople } from "@/lib/harmonia/use-item-people";
import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { useDoneMark } from "@/components/ui/done-mark";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { useOptionalAppShellSession } from "@/components/app-shell/store/app-shell-session-context";
import { LoadError } from "@/components/ui/load-error";
import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import { observer } from "mobx-react-lite";
import { FormattedMessage, useIntl } from "react-intl";

import { Box } from "@/components/ui/layout/box";
import { TypographyP } from "@/components/ui/typography";
import { AGENT_DISPLAY_NAME } from "@/lib/projects/issue-sheet/issue-comment-agent";
import { AGENT_MENTION_HREF } from "@/packages/documents/editing-markdown/mention-links";
import { organizationImages } from "@/lib/files/organization-images";
import { IssueDetailSkeleton } from "@/packages/queries/answering-queries/issue-detail-skeleton";
import { IssueDetailView } from "@/packages/queries/answering-queries/issue-detail-view";

import { WorkspaceIssueCommentThread } from "./workspace-issue-comment-thread";
import { IssueDuplicateBanner } from "@/packages/queries/answering-queries/issue-duplicate-banner";
import { useIssueDetailLinkScope } from "./issue-detail-link-scope";
import { buildIssueCatHref, buildIssueDetailHref } from "./issue-detail-utils";
import { WorkspaceIssueRelationshipRows } from "./workspace-issue-relationship-rows";
import {
  currentAgentReply,
  currentStatusSince,
  feedComments,
  useIssueFeedQuery,
} from "./use-issue-feed";
import { WorkspaceIssueStatusPanel } from "./workspace-issue-status-panel";
import { issueStatusPanelMessages as statusPanelMessages } from "@/packages/queries/answering-queries/issue-status-panel.messages";
import { useIssueCommentMutations } from "./use-issue-comments";
import {
  isDraftableCustomColumn,
  isIssueSheetColumnVisible,
  listDetailPanelColumns,
} from "@/packages/queries/answering-queries/issue-sheet-column-utils";
import {
  IssueDetailDraftStoreProvider,
  useIssueDetailDraftStore,
} from "./store/issue-detail-draft-store-context";
import { WorkspaceIssueWatchControl } from "./workspace-issue-watch-control";
import { useAssignableIssueMembersQuery } from "./use-assignable-issue-members";
import { useIssueDetailMutations } from "./use-issue-detail-mutations";
import { useIssueDetailQuery } from "./use-issue-detail-query";
import { useIssueRelationshipsQuery } from "./use-issue-relationships-query";
import { useIssueSheetColumnsQuery } from "./use-issue-sheet-columns-query";
import { issueDetailPanelMessages as messages } from "@/packages/queries/answering-queries/issue-detail-panel.messages";
import { type IssueDetailSidebarScope } from "./issue-detail-sidebar-state";
import { useIssueDetailSidebarOpen } from "./use-issue-detail-sidebar-open";
import { useProjectPageQuery } from "../../projects/[projectId]/_components/project-page-shell";

export type IssueDetailPanelHandle = {
  isDirty: () => boolean;
  savePending: () => Promise<void>;
  beginCloseConfirm: () => void;
  endCloseConfirm: () => void;
  discardPending: () => void;
};

type IssueDetailPanelProps = {
  organizationSlug: string;
  projectId: string;
  issueId: string;
  onDirtyChange?: (dirty: boolean) => void;
  onDeleted?: () => void;
  canDelete?: boolean;
  defaultSidebarOpen?: boolean;
  sidebarStorageScope?: IssueDetailSidebarScope;
};

export const IssueDetailPanel = forwardRef<IssueDetailPanelHandle, IssueDetailPanelProps>(
  function IssueDetailPanel(props, ref) {
    return (
      <IssueDetailDraftStoreProvider issueId={props.issueId}>
        <IssueDetailPanelView {...props} ref={ref} />
      </IssueDetailDraftStoreProvider>
    );
  },
);

/** The parts of a change that are text. */
function onlyText(change: Record<string, unknown> = {}): Record<string, string> {
  return Object.fromEntries(
    Object.entries(change).filter(
      (entry): entry is [string, string] => typeof entry[1] === "string",
    ),
  );
}

const IssueDetailPanelView = observer(
  forwardRef<IssueDetailPanelHandle, IssueDetailPanelProps>(function IssueDetailPanelView(
    {
      organizationSlug,
      projectId,
      issueId,
      onDirtyChange,
      onDeleted,
      canDelete = false,
      defaultSidebarOpen = true,
      sidebarStorageScope = "issue-detail",
    },
    ref,
  ) {
    const intl = useIntl();
    // Named after the field it stands beside. The title's stands above it, beside the identifier.
    const done = useDoneMark();
    const issueQuery = useIssueDetailQuery({
      organizationSlug,
      projectId,
      issueId,
    });
    const columnsQuery = useIssueSheetColumnsQuery({
      organizationSlug,
      projectId,
    });
    const projectQuery = useProjectPageQuery(organizationSlug, projectId);
    const assignableMembersQuery = useAssignableIssueMembersQuery({
      organizationSlug,
      projectId,
    });
    const relationshipsQuery = useIssueRelationshipsQuery({
      organizationSlug,
      projectId,
      issueId,
    });
    // The same feed as the comments, for the agent's row in the side panel.
    const feedQuery = useIssueFeedQuery({
      organizationSlug,
      projectId,
      issueId: issueQuery.data?.id ?? "",
    });
    const agentReply = currentAgentReply(feedComments(feedQuery.data?.pages ?? []));
    const statusSince = currentStatusSince(issueQuery.data, feedQuery.data?.pages ?? []);
    const canAskAgent = useOptionalAppShellSession()?.canAskAgentInQueries ?? false;
    const { createComment, retryAgentReply } = useIssueCommentMutations({
      organizationSlug,
      projectId,
      issueId: issueQuery.data?.id ?? "",
    });
    const failure = useFailureNotice();
    // The field that the notice is about, which shows it.
    const [failedField, setFailedField] = useState("");
    const showFailure = (field: string, title: string, cause?: Error | string) => {
      setFailedField(field);
      failure.show(title, cause);
    };
    const askAgent = () => {
      const onError = () =>
        showFailure("agent", intl.formatMessage(statusPanelMessages.askAgentError));
      failure.clear();
      if (agentReply?.status === "failed") {
        retryAgentReply.mutate(agentReply.askedInCommentId, { onError });
        return;
      }
      // The same comment someone would write, so the thread shows who asked and what for.
      const question = intl.formatMessage(statusPanelMessages.askAgentComment);
      createComment.mutate(
        { body: `[@${AGENT_DISPLAY_NAME}](${AGENT_MENTION_HREF}) ${question}` },
        { onError },
      );
    };
    const linkScope = useIssueDetailLinkScope();
    const members = assignableMembersQuery.data?.members ?? [];
    const actorUserId = members.find((member) => member.isCurrentUser)?.userId;

    const draftStore = useIssueDetailDraftStore();

    const { updateIssue, setValue, deleteIssue, cancelPending } = useIssueDetailMutations({
      organizationSlug,
      projectId,
      issueId,
      actorUserId,
      memberName: (userId) => members.find((member) => member.userId === userId)?.displayName,
      isTextColumn: (key) =>
        columnsQuery.data?.some(
          (column) => column.key === key && isDraftableCustomColumn(column),
        ) ?? false,
      onSaved: (field) => done.show(intl.formatMessage(messages.saved), field),
      onSaveStarted: failure.clear,
      onSaveFailed: (field, error) =>
        showFailure(field, intl.formatMessage(messages.updateFailed), error),
      onRefused: ({ fields, values }) =>
        draftStore.restoreRefused({ ...onlyText(fields), values: onlyText(values) }),
      onDeleted,
    });

    const issue = issueQuery.data;
    const titleDraft = draftStore.titleDraft;
    const descriptionDraft = draftStore.descriptionDraft;
    const ownerNoteDraft = draftStore.ownerNoteDraft;
    const customColumnDrafts = draftStore.customColumnDrafts;
    const [sidebarOpen, setSidebarOpen] = useIssueDetailSidebarOpen(
      sidebarStorageScope,
      issueId,
      defaultSidebarOpen,
    );
    const isSaving = updateIssue.isPending || setValue.isPending || deleteIssue.isPending;

    const issueRef = useRef(issue);
    const detailColumnsRef = useRef<ReturnType<typeof listDetailPanelColumns>>([]);
    issueRef.current = issue;

    const detailColumns = useMemo(
      () => listDetailPanelColumns(columnsQuery.data ?? []),
      [columnsQuery.data],
    );
    detailColumnsRef.current = detailColumns;
    const columns = columnsQuery.data ?? [];
    const showPriorityField = isIssueSheetColumnVisible(columns, "priority");
    const showOwnerNoteField = isIssueSheetColumnVisible(columns, "owner_note");

    useEffect(() => {
      draftStore.syncIssue(issue);
    }, [draftStore, issue]);

    useEffect(() => {
      draftStore.syncCustomColumns(issue, detailColumns);
    }, [draftStore, issue, detailColumns]);

    const people = useItemPeople({
      kind: "query",
      projectId,
      id: issue?.id,
      // So that the others wait, instead of writing another text meanwhile.
      editing: draftStore.isHandleDirty(issue, detailColumns),
    });

    useEffect(() => {
      if (!onDirtyChange) {
        return;
      }
      onDirtyChange(draftStore.reportDirty(issue, detailColumns));
    }, [
      draftStore,
      issue,
      titleDraft,
      descriptionDraft,
      ownerNoteDraft,
      customColumnDrafts,
      detailColumns,
      onDirtyChange,
    ]);

    useImperativeHandle(ref, () => ({
      isDirty: () => draftStore.isHandleDirty(issueRef.current, detailColumnsRef.current),
      beginCloseConfirm: () => {
        draftStore.beginCloseConfirm();
      },
      endCloseConfirm: () => {
        draftStore.endCloseConfirm();
      },
      discardPending: () => {
        cancelPending();
        const current = issueRef.current;
        if (current) {
          draftStore.discardCustomColumnDrafts(current, detailColumnsRef.current);
        } else {
          draftStore.beginCloseConfirm();
        }
      },
      savePending: async () => {
        const current = issueRef.current;
        if (!current) {
          return;
        }

        const plan = draftStore.buildSavePlan(current, detailColumnsRef.current);
        if (!plan.ok) {
          // The note under the text asks which one stays.
          if (plan.error === "text_changed") throw new Error(plan.error);
          showFailure(
            "title",
            intl.formatMessage(messages.updateFailed),
            intl.formatMessage(messages.titleRequired),
          );
          throw new Error(plan.error);
        }

        if (Object.keys(plan.issueUpdates).length > 0) {
          await updateIssue.mutateAsync(plan.issueUpdates);
        }
        if (plan.ownerNote !== null) {
          await setValue.mutateAsync({
            columnKey: "owner_note",
            value: plan.ownerNote,
          });
        }
        for (const column of plan.customColumns) {
          await setValue.mutateAsync(column);
        }
      },
    }));

    if (issueQuery.isLoading) {
      return (
        <Box
          aria-busy="true"
          aria-live="polite"
          display="flex"
          minHeight="0"
          flexSize="grow"
          flexDirection="column"
        >
          <VisuallyHidden>
            <FormattedMessage {...messages.loading} />
          </VisuallyHidden>
          <IssueDetailSkeleton />
        </Box>
      );
    }

    if (issueQuery.isError) {
      return (
        <Box paddingX="3u" paddingY="2u">
          <LoadError
            title={<FormattedMessage {...messages.loadError} />}
            onRetry={() => void issueQuery.refetch()}
          />
        </Box>
      );
    }

    if (!issue) {
      return (
        <Box paddingX="3u" paddingY="2u">
          <TypographyP size="small" tone="subtle">
            <FormattedMessage {...messages.notFound} />
          </TypographyP>
        </Box>
      );
    }

    const canEdit = issue.canEdit !== false;
    const contentEditorHref = buildIssueCatHref(
      organizationSlug,
      projectId,
      issue,
      projectQuery.data?.targetLocales,
    );
    const contentEditorLink = contentEditorHref ? (
      <OrgNavLink href={contentEditorHref} />
    ) : undefined;
    const priority = typeof issue.values.priority === "string" ? issue.values.priority : "";
    const confirmDelete = () => {
      cancelPending();
      deleteIssue.mutate(undefined, { onSuccess: () => draftStore.setDeleteOpen(false) });
    };

    return (
      <IssueDetailView
        issue={issue}
        draftStore={draftStore}
        canEdit={canEdit}
        canDelete={canDelete}
        isSaving={isSaving}
        showOwnerNote={showOwnerNoteField}
        columns={detailColumns}
        columnsError={
          columnsQuery.isError
            ? { onRetry: () => void columnsQuery.refetch(), isRetrying: columnsQuery.isFetching }
            : null
        }
        members={members}
        isLoadingMembers={assignableMembersQuery.isLoading}
        images={organizationImages({ organizationSlug, projectId })}
        sidebarOpen={sidebarOpen}
        onSidebarOpenChange={setSidebarOpen}
        done={done}
        failure={failure.notice}
        failedField={failedField}
        onSave={(changes) => updateIssue.mutate(changes)}
        onSaveValue={(columnKey, value) => setValue.mutate({ columnKey, value })}
        deletion={{
          isPending: deleteIssue.isPending,
          error: deleteIssue.error,
          onConfirm: confirmDelete,
          onReset: deleteIssue.reset,
        }}
        people={<HereToo people={people} />}
        banner={
          <IssueDuplicateBanner
            relationships={relationshipsQuery.data ?? []}
            getIssueHref={({ projectId: otherProjectId, issueId: otherIssueId }) =>
              buildIssueDetailHref({
                organizationSlug,
                projectId: otherProjectId,
                issueId: otherIssueId,
                scope: linkScope,
              })
            }
          />
        }
        contentEditorHref={contentEditorHref}
        contentEditorLink={contentEditorLink}
        discussion={
          <>
            <WorkspaceIssueWatchControl
              organizationSlug={organizationSlug}
              projectId={projectId}
              issueId={issue.id}
              isWatching={issue.isWatching}
              disabled={isSaving}
            />
            <WorkspaceIssueCommentThread
              organizationSlug={organizationSlug}
              projectId={projectId}
              issueId={issue.id}
            />
          </>
        }
        statusPanel={
          <WorkspaceIssueStatusPanel
            organizationSlug={organizationSlug}
            projectId={projectId}
            issue={issue}
            contentEditorHref={contentEditorHref}
            contentEditorLink={contentEditorLink}
            relationshipRows={
              <WorkspaceIssueRelationshipRows
                organizationSlug={organizationSlug}
                projectId={projectId}
                issueId={issue.id}
                relationships={relationshipsQuery.data ?? []}
                isLoading={relationshipsQuery.isLoading}
                isError={relationshipsQuery.isError}
                disabled={isSaving}
                canEdit={canEdit}
              />
            }
            statusSince={statusSince}
            needsYou={
              actorUserId !== undefined &&
              issue.assigneeUserId === actorUserId &&
              (issue.status === "open" || issue.status === "in_progress")
            }
            markAt={done.markAt}
            priority={showPriorityField ? priority : undefined}
            projectLocales={projectQuery.data?.targetLocales ?? []}
            shortcutsEnabled={sidebarOpen}
            onPriorityChange={(value) => setValue.mutate({ columnKey: "priority", value })}
            agentReply={agentReply}
            askingAgent={createComment.isPending || retryAgentReply.isPending}
            onAskAgent={canAskAgent ? askAgent : undefined}
            members={members}
            membersLoading={assignableMembersQuery.isLoading}
            canEdit={canEdit}
            disabled={isSaving}
            onChange={(changes) => updateIssue.mutate(changes)}
          />
        }
      />
    );
  }),
);
