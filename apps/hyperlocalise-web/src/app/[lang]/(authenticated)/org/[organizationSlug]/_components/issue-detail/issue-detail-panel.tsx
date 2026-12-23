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
import { LoadError } from "@/components/ui/load-error";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  forwardRef,
  useEffect,
  useId,
  useImperativeHandle,
  useMemo,
  useRef,
  type ReactNode,
} from "react";
import { observer } from "mobx-react-lite";
import {
  ArrowSquareOutIcon,
  SidebarSimpleIcon,
  DotsThreeCircleIcon,
  FileIcon,
  FlagIcon,
  LayoutIcon,
  TagIcon,
  TranslateIcon,
  TrashIcon,
} from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";
import { toast } from "sonner";

import { Row } from "@/components/ui/layout/row";
import { Box } from "@/components/ui/layout/box";
import { Rows } from "@/components/ui/layout/rows";
import { Button } from "@/components/ui/button";
import { useCopy } from "@/components/ui/use-copy";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import {
  StatusPanelProperties,
  StatusPanelProperty,
  StatusPanelTitle,
} from "@/components/ui/status-panel";
import { Textarea } from "@/components/ui/textarea";
import { Text, TypographyH2, TypographyP } from "@/components/ui/typography";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import {
  IssueColumnIcon,
  resolveIssueSheetColumnIcon,
} from "@/components/issue-column-icon/issue-column-icon";
import { formatLocaleOptionLabel } from "@/lib/i18n/locale-display-names.messages";
import { issueSheetTemplateLabel } from "@/lib/projects/issue-sheet/issue-sheet-templates";
import { cn } from "@/lib/primitives/cn";

import { IssueCustomColumnField } from "./issue-custom-column-field";
import { IssueMarkdownField } from "./issue-markdown-field";
import { issueMarkdownFieldMessages as markdownFieldMessages } from "./issue-markdown-field.messages";
import { IssueCommentThread } from "./issue-comment-thread";
import { IssueDuplicateBanner } from "./issue-duplicate-banner";
import {
  buildIssueCatHref,
  isHttpOrHttpsUrl,
  issuePriorityValues,
  issueTypeLabel,
  linkKindLabel,
} from "./issue-detail-utils";
import { IssueLocalePicker } from "./issue-locale-picker";
import { IssueSourcePathPicker } from "./issue-source-path-picker";
import { IssuePriorityIcon } from "./issue-priority-icon";
import { IssueRelationshipSection } from "./issue-relationship-section";
import { currentAgentReply, feedComments, useIssueFeedQuery } from "./use-issue-feed";
import { IssueStatusPanel } from "./issue-status-panel";
import {
  customColumnValueFromIssue,
  isIssueSheetColumnVisible,
  isMainContentCustomColumn,
  isSidebarCustomColumn,
  listDetailPanelColumns,
} from "./issue-sheet-column-utils";
import { ownerNoteFromIssue } from "./store/issue-detail-draft-store";
import {
  IssueDetailDraftStoreProvider,
  useIssueDetailDraftStore,
} from "./store/issue-detail-draft-store-context";
import { IssueTypePicker, type IssueTypeValue } from "./issue-type-picker";
import { IssueWatchControl } from "./issue-watch-control";
import { useAssignableIssueMembersQuery } from "./use-assignable-issue-members";
import { useIssueDetailMutations } from "./use-issue-detail-mutations";
import { useIssueDetailQuery } from "./use-issue-detail-query";
import { useIssueRelationshipsQuery } from "./use-issue-relationships-query";
import { useIssueSheetColumnsQuery } from "./use-issue-sheet-columns-query";
import { issueDetailPanelMessages as messages } from "./issue-detail-panel.messages";
import { type IssueDetailSidebarScope } from "./issue-detail-sidebar-state";
import { useIssueDetailSidebarOpen } from "./use-issue-detail-sidebar-open";
import { issueSheetSharedMessages as sharedMessages } from "../../projects/[projectId]/issue-sheet/_components/issue-sheet-shared.messages";
import { useProjectPageQuery } from "../../projects/[projectId]/_components/project-page-shell";
import {
  issueContentFieldClassName,
  issuePropertyControlClassName,
} from "./issue-property-control";

export type IssueDetailPanelHandle = {
  isDirty: () => boolean;
  savePending: () => Promise<void>;
  beginCloseConfirm: () => void;
  endCloseConfirm: () => void;
  discardPending: () => void;
};

function ReadOnlyValue({
  value,
  empty,
  className,
}: {
  value: string | null;
  empty: string;
  className?: string;
}) {
  return (
    <TypographyP className={cn("leading-5", className)} size="small" tone="content">
      {value?.trim() ? value : empty}
    </TypographyP>
  );
}

function LinkedContextRow({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <Box display="grid" spacing="0.5u">
      <Text tagName="span" size="xsmall" tone="subtle">
        {label}
      </Text>
      <Text tagName="div" size="small" tone="content">
        {children}
      </Text>
    </Box>
  );
}

function IssueDetailSkeleton() {
  return (
    <div className="grid h-full min-h-0 flex-1 grid-rows-[minmax(0,1fr)_auto] overflow-hidden md:grid-cols-[minmax(0,1fr)_20rem] md:grid-rows-none">
      <Box
        display="flex"
        minHeight="0"
        flexDirection="column"
        spacing="2u"
        overflow="scrollY"
        paddingX="3u"
        paddingY="2.5u"
      >
        <Skeleton height={8} width="2/3" />
        <Skeleton height={40} width="full" />
        <Skeleton height={24} width="full" />
      </Box>
      <aside className="flex min-h-0 flex-col gap-3 overflow-y-auto border-t border-border px-5 py-5 md:border-t-0 md:border-s">
        <Skeleton height={8} width="full" />
        <Skeleton height={7} width={24} align="end" />
        <Skeleton height={7} width={20} align="end" />
        <Skeleton height={7} width={28} align="end" />
        <Skeleton height={7} width={16} align="end" />
        <Box paddingTop="1u">
          <Skeleton height={7} width={24} align="end" />
        </Box>
      </aside>
    </div>
  );
}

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
    const { copy: copyIssueId } = useCopy({
      successToast: intl.formatMessage(messages.copiedIssueId),
    });
    const emptyValue = intl.formatMessage(sharedMessages.emptyValue);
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
    const relationships = relationshipsQuery.data ?? [];
    // The same feed as the comments, for the agent's row in the side panel.
    const feedQuery = useIssueFeedQuery({
      organizationSlug,
      projectId,
      issueId: issueQuery.data?.id ?? "",
    });
    const agentReply = currentAgentReply(feedComments(feedQuery.data?.pages ?? []));
    const actorUserId = assignableMembersQuery.data?.members.find(
      (member) => member.isCurrentUser,
    )?.userId;

    const { updateIssue, setValue, deleteIssue, cancelPending } = useIssueDetailMutations({
      organizationSlug,
      projectId,
      issueId,
      actorUserId,
      onSaved: () => toast.success(intl.formatMessage(messages.saved)),
      onDeleted,
    });

    const issue = issueQuery.data;
    const draftStore = useIssueDetailDraftStore();
    const titleDraft = draftStore.titleDraft;
    const descriptionDraft = draftStore.descriptionDraft;
    const ownerNoteDraft = draftStore.ownerNoteDraft;
    const customColumnDrafts = draftStore.customColumnDrafts;
    const isDeleteOpen = draftStore.isDeleteOpen;
    const sidebarId = useId();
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
          toast.error(intl.formatMessage(messages.titleRequired));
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

    const priorityItems = useMemo(
      () => issuePriorityValues.map((value) => ({ value, label: value })),
      [],
    );

    const sidebarCustomColumns = useMemo(
      () => detailColumns.filter(isSidebarCustomColumn),
      [detailColumns],
    );
    const mainCustomColumns = useMemo(
      () => detailColumns.filter(isMainContentCustomColumn),
      [detailColumns],
    );

    const saveCustomColumnValue = (columnKey: string, value: unknown) => {
      if (draftStore.suppressAutoSave) {
        return;
      }
      setValue.mutate({ columnKey, value });
    };

    const saveCustomColumnDraft = (columnKey: string) => {
      if (draftStore.suppressAutoSave) {
        return;
      }
      const current = issueRef.current;
      if (!current) {
        return;
      }
      const draft = draftStore.customColumnDrafts[columnKey];
      if (draft === undefined) {
        return;
      }
      if (draft === customColumnValueFromIssue(current, columnKey)) {
        return;
      }
      setValue.mutate({ columnKey, value: draft });
    };

    const showCustomColumns = columnsQuery.isSuccess;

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
          <TypographyP className="sr-only">
            <FormattedMessage {...messages.loading} />
          </TypographyP>
          <IssueDetailSkeleton />
        </Box>
      );
    }

    if (issueQuery.isError) {
      return (
        <Box paddingX="3u" paddingY="2.5u">
          <LoadError
            title={<FormattedMessage {...messages.loadError} />}
            onRetry={() => void issueQuery.refetch()}
          />
        </Box>
      );
    }

    if (!issue) {
      return (
        <Box paddingX="3u" paddingY="2.5u">
          <TypographyP size="small" tone="subtle">
            <FormattedMessage {...messages.notFound} />
          </TypographyP>
        </Box>
      );
    }

    const canEdit = issue.canEdit !== false;
    const contentEditorHref = buildIssueCatHref(organizationSlug, projectId, issue);
    const showExternalLink = Boolean(
      issue.linkUrl && issue.linkUrl !== contentEditorHref && isHttpOrHttpsUrl(issue.linkUrl),
    );
    const sidebarToggleLabel = intl.formatMessage(
      sidebarOpen ? messages.collapseSidebar : messages.expandSidebar,
    );
    const priority = typeof issue.values.priority === "string" ? issue.values.priority : "";
    const hasLinkedContext = Boolean(
      issue.translationKeyId || issue.key || issue.sourceText || issue.segmentId || issue.linkKind,
    );

    const saveTitle = () => {
      if (draftStore.suppressAutoSave) {
        return;
      }
      const next = titleDraft.trim();
      if (!next || next === issue.title) {
        return;
      }
      updateIssue.mutate({ title: next });
    };

    const saveDescription = () => {
      if (draftStore.suppressAutoSave) {
        return;
      }
      if (descriptionDraft === issue.description) {
        return;
      }
      updateIssue.mutate({ description: descriptionDraft });
    };

    const saveOwnerNote = () => {
      if (draftStore.suppressAutoSave) {
        return;
      }
      const current = ownerNoteFromIssue(issue);
      if (ownerNoteDraft === current) {
        return;
      }
      setValue.mutate({ columnKey: "owner_note", value: ownerNoteDraft });
    };

    const confirmDelete = async () => {
      cancelPending();
      await deleteIssue.mutateAsync();
      draftStore.setDeleteOpen(false);
    };

    return (
      <>
        <div
          className={cn(
            "grid h-full min-h-0 flex-1 grid-rows-[minmax(0,1fr)_auto] overflow-hidden lg:grid-rows-none",
            sidebarOpen ? "lg:grid-cols-[minmax(0,1fr)_20rem]" : "lg:grid-cols-[minmax(0,1fr)]",
          )}
          aria-busy={isSaving}
        >
          <Box
            display="flex"
            minHeight="0"
            minWidth="0"
            flexDirection="column"
            spacing="1.5u"
            overflow="scrollY"
            paddingX="3u"
            paddingY="2.5u"
          >
            <IssueDuplicateBanner
              organizationSlug={organizationSlug}
              relationships={relationships}
            />
            <Row spacing="1u" alignX="spaceBetween" alignY="center">
              <button
                type="button"
                className="font-mono text-xs text-muted-foreground tabular-nums hover:text-foreground"
                onClick={() => void copyIssueId(issue.identifier)}
              >
                {issue.identifier}
              </button>
              <Row spacing="0.5u" alignY="center" width="auto">
                {canDelete && canEdit ? (
                  <DropdownMenu>
                    <DropdownMenuTrigger
                      render={
                        <Button
                          type="button"
                          size="icon-sm"
                          variant="ghost"
                          aria-label={intl.formatMessage(messages.queryActions)}
                          disabled={isSaving}
                        />
                      }
                    >
                      <DotsThreeCircleIcon className="size-4" />
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" minWidth="3xs">
                      <DropdownMenuItem
                        variant="destructive"
                        disabled={isSaving}
                        onClick={() => draftStore.setDeleteOpen(true)}
                      >
                        <FormattedMessage {...messages.deleteQuery} />
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                ) : null}
                <Tooltip>
                  <TooltipTrigger
                    render={
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        // Small screens stack the properties under the query, where they always show.
                        className="hidden aria-expanded:bg-transparent aria-expanded:hover:bg-muted lg:inline-flex"
                        aria-label={sidebarToggleLabel}
                        aria-expanded={sidebarOpen}
                        aria-controls={sidebarId}
                        onClick={() => setSidebarOpen(!sidebarOpen)}
                      />
                    }
                  >
                    <SidebarSimpleIcon className="size-4 -scale-x-100 rtl:scale-x-100" />
                  </TooltipTrigger>
                  <TooltipContent>{sidebarToggleLabel}</TooltipContent>
                </Tooltip>
              </Row>
            </Row>
            {canEdit ? (
              <Textarea
                value={titleDraft}
                onChange={(event) => draftStore.setTitleDraft(event.currentTarget.value)}
                onBlur={saveTitle}
                disabled={isSaving}
                aria-label={intl.formatMessage(messages.fieldTitle)}
                rows={1}
                className={cn(
                  issueContentFieldClassName,
                  "min-h-10 shrink-0 overflow-hidden text-lg font-semibold md:min-h-10 md:text-xl",
                )}
              />
            ) : (
              <TypographyH2 className="px-2 text-lg font-semibold md:text-xl">
                {issue.title}
              </TypographyH2>
            )}

            <IssueMarkdownField
              key={`${issue.id}-description`}
              value={descriptionDraft}
              onChange={(value) => draftStore.setDescriptionDraft(value)}
              onCommit={saveDescription}
              disabled={isSaving}
              readOnly={!canEdit}
              placeholder={intl.formatMessage(messages.fieldDescription)}
              emptyMessage={intl.formatMessage(markdownFieldMessages.emptyDescription)}
              ariaLabel={intl.formatMessage(messages.fieldDescription)}
              imageUpload={{ organizationSlug, projectId }}
            />

            {showOwnerNoteField ? (
              <Box paddingTop="1u">
                <Box tagName="section" display="grid" spacing="1u" border="top" paddingTop="2u">
                  <TypographyP size="small" weight="medium" tone="content">
                    <FormattedMessage {...messages.fieldOwnerNote} />
                  </TypographyP>
                  <IssueMarkdownField
                    key={`${issue.id}-owner-note`}
                    value={ownerNoteDraft}
                    onChange={(value) => draftStore.setOwnerNoteDraft(value)}
                    onCommit={saveOwnerNote}
                    disabled={isSaving}
                    readOnly={!canEdit}
                    placeholder={intl.formatMessage(messages.fieldOwnerNotePlaceholder)}
                    emptyMessage={intl.formatMessage(markdownFieldMessages.emptyOwnerNote)}
                    ariaLabel={intl.formatMessage(messages.fieldOwnerNote)}
                    imageUpload={{ organizationSlug, projectId }}
                  />
                </Box>
              </Box>
            ) : null}

            {showCustomColumns
              ? mainCustomColumns.map((column) => (
                  <Box key={column.id} paddingTop="1u">
                    <Box tagName="section" display="grid" spacing="1u" border="top" paddingTop="2u">
                      <TypographyP
                        className="inline-flex items-center gap-1.5"
                        size="small"
                        weight="medium"
                        tone="content"
                      >
                        <IssueColumnIcon iconId={column.icon} className="text-muted-foreground" />
                        {column.label}
                      </TypographyP>
                      <IssueCustomColumnField
                        column={column}
                        value={issue.values[column.key]}
                        draft={customColumnDrafts[column.key] ?? ""}
                        emptyValue={emptyValue}
                        disabled={isSaving}
                        readOnly={!canEdit}
                        variant="main"
                        members={assignableMembersQuery.data?.members ?? []}
                        membersLoading={assignableMembersQuery.isLoading}
                        imageUpload={{ organizationSlug, projectId }}
                        onDraftChange={(value) =>
                          draftStore.setCustomColumnDraft(column.key, value)
                        }
                        onCommit={() => saveCustomColumnDraft(column.key)}
                        onChange={(value) => saveCustomColumnValue(column.key, value)}
                      />
                    </Box>
                  </Box>
                ))
              : null}

            {hasLinkedContext ? (
              <Box paddingTop="1u">
                <Box tagName="section" display="grid" spacing="1.5u" border="top" paddingTop="2u">
                  <Row spacing="1u" alignX="spaceBetween" alignY="center" width="auto">
                    <TypographyP
                      className="inline-flex items-center gap-1.5"
                      size="small"
                      weight="medium"
                      tone="content"
                    >
                      <ArrowSquareOutIcon className="size-3.5 text-muted-foreground" />
                      <FormattedMessage {...messages.linkedContext} />
                    </TypographyP>
                    {issue.translationKeyId && canEdit ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        disabled={isSaving}
                        onClick={() => {
                          updateIssue.mutate(
                            { translationKeyId: null },
                            {
                              onSuccess: () => {
                                toast.success(intl.formatMessage(messages.stringUnlinked));
                              },
                            },
                          );
                        }}
                      >
                        <FormattedMessage {...messages.unlinkString} />
                      </Button>
                    ) : null}
                  </Row>
                  <Box display="grid" spacing="1.5u">
                    {issue.key ? (
                      <LinkedContextRow label={<FormattedMessage {...messages.fieldKey} />}>
                        <ReadOnlyValue value={issue.key} empty={emptyValue} />
                      </LinkedContextRow>
                    ) : null}
                    {issue.segmentId ? (
                      <LinkedContextRow label={<FormattedMessage {...messages.fieldSegmentId} />}>
                        <ReadOnlyValue value={issue.segmentId} empty={emptyValue} />
                      </LinkedContextRow>
                    ) : null}
                    {issue.sourceText ? (
                      <LinkedContextRow label={<FormattedMessage {...messages.fieldSourceText} />}>
                        <ReadOnlyValue value={issue.sourceText} empty={emptyValue} />
                      </LinkedContextRow>
                    ) : null}
                    {issue.linkKind ? (
                      <LinkedContextRow label={<FormattedMessage {...messages.fieldLink} />}>
                        <ReadOnlyValue
                          value={linkKindLabel(intl, issue.linkKind)}
                          empty={emptyValue}
                        />
                      </LinkedContextRow>
                    ) : null}
                  </Box>
                </Box>
              </Box>
            ) : null}

            <IssueRelationshipSection
              organizationSlug={organizationSlug}
              projectId={projectId}
              issueId={issue.id}
              relationships={relationships}
              isLoading={relationshipsQuery.isLoading}
              isError={relationshipsQuery.isError}
              disabled={isSaving}
              canEdit={canEdit}
            />

            <IssueWatchControl
              organizationSlug={organizationSlug}
              projectId={projectId}
              issueId={issue.id}
              isWatching={issue.isWatching}
              disabled={isSaving}
            />

            <IssueCommentThread
              organizationSlug={organizationSlug}
              projectId={projectId}
              issueId={issue.id}
            />
          </Box>

          <aside
            id={sidebarId}
            className={cn(
              // Below the query on small screens, so it must leave the query itself room to scroll.
              "flex min-h-0 flex-col gap-1 overflow-y-auto border-t border-border px-5 py-5 max-lg:max-h-[50dvh] lg:border-t-0 lg:border-s",
              !sidebarOpen && "lg:hidden",
            )}
          >
            {columnsQuery.isError ? (
              <LoadError
                size="compact"
                title={<FormattedMessage {...messages.loadColumnsError} />}
                onRetry={() => void columnsQuery.refetch()}
                retrying={columnsQuery.isFetching}
              />
            ) : null}

            <Rows spacing="3u">
              <IssueStatusPanel
                organizationSlug={organizationSlug}
                issue={issue}
                contentEditorHref={contentEditorHref}
                externalLink={
                  showExternalLink && issue.linkUrl
                    ? {
                        href: issue.linkUrl,
                        label: issue.linkLabel || intl.formatMessage(messages.openLink),
                      }
                    : null
                }
                relationships={relationships}
                agentReply={agentReply}
                members={assignableMembersQuery.data?.members ?? []}
                membersLoading={assignableMembersQuery.isLoading}
                canEdit={canEdit}
                disabled={isSaving}
                onChange={(changes) => updateIssue.mutate(changes)}
              />

              <Box>
                <StatusPanelTitle>
                  <FormattedMessage {...messages.properties} />
                </StatusPanelTitle>
                <StatusPanelProperties>
                  <StatusPanelProperty
                    inset
                    icon={TagIcon}
                    label={<FormattedMessage {...messages.fieldType} />}
                  >
                    {canEdit ? (
                      <IssueTypePicker
                        value={issue.issueType as IssueTypeValue}
                        onValueChange={(value) => {
                          updateIssue.mutate({ issueType: value });
                        }}
                        disabled={isSaving}
                        appearance="plain"
                        aria-label={intl.formatMessage(messages.fieldType)}
                        variant="ghost"
                      />
                    ) : (
                      <ReadOnlyValue
                        value={issueTypeLabel(intl, issue.issueType)}
                        empty={emptyValue}
                        className="truncate px-2"
                      />
                    )}
                  </StatusPanelProperty>

                  {showPriorityField ? (
                    <StatusPanelProperty
                      inset
                      icon={FlagIcon}
                      label={<FormattedMessage {...messages.fieldPriority} />}
                    >
                      {canEdit ? (
                        <Select
                          value={priority || null}
                          items={priorityItems}
                          onValueChange={(value) => {
                            if (value) {
                              setValue.mutate({ columnKey: "priority", value });
                            }
                          }}
                          disabled={isSaving}
                        >
                          <SelectTrigger
                            aria-label={intl.formatMessage(messages.fieldPriority)}
                            variant="ghost"
                            size="sm"
                            width="full"
                          >
                            {priority ? (
                              <Row
                                tagName="span"
                                spacing="1u"
                                alignY="center"
                                width="auto"
                                minWidth="0"
                              >
                                <IssuePriorityIcon priority={priority} size="sm" />
                                <Text tagName="span" lineClamp={1} size="inherit">
                                  {priorityItems.find((item) => item.value === priority)?.label ??
                                    priority}
                                </Text>
                              </Row>
                            ) : (
                              <SelectValue placeholder={emptyValue} />
                            )}
                          </SelectTrigger>
                          <SelectContent>
                            {priorityItems.map((item) => (
                              <SelectItem key={item.value} value={item.value} label={item.label}>
                                <Row tagName="span" spacing="1u" alignY="center" width="auto">
                                  <IssuePriorityIcon priority={item.value} size="sm" />
                                  {item.label}
                                </Row>
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      ) : (
                        <ReadOnlyValue
                          value={priority}
                          empty={emptyValue}
                          className="truncate px-2"
                        />
                      )}
                    </StatusPanelProperty>
                  ) : null}

                  {issue.templateKey ? (
                    <StatusPanelProperty
                      inset
                      icon={LayoutIcon}
                      label={<FormattedMessage {...messages.fieldTemplate} />}
                    >
                      <ReadOnlyValue
                        value={issueSheetTemplateLabel(intl, issue.templateKey)}
                        empty={emptyValue}
                        className="truncate px-2"
                      />
                    </StatusPanelProperty>
                  ) : null}

                  <StatusPanelProperty
                    inset
                    icon={TranslateIcon}
                    label={<FormattedMessage {...messages.fieldLocale} />}
                  >
                    {canEdit ? (
                      <IssueLocalePicker
                        value={issue.targetLocale}
                        locales={projectQuery.data?.targetLocales ?? []}
                        allowClear
                        disabled={isSaving}
                        size="sm"
                        variant="ghost"
                        aria-label={intl.formatMessage(messages.fieldLocale)}
                        onValueChange={(targetLocale) => {
                          updateIssue.mutate({ targetLocale });
                        }}
                      />
                    ) : (
                      <ReadOnlyValue
                        value={
                          issue.targetLocale
                            ? formatLocaleOptionLabel(intl, issue.targetLocale)
                            : null
                        }
                        empty={emptyValue}
                        className="truncate px-2"
                      />
                    )}
                  </StatusPanelProperty>

                  <StatusPanelProperty
                    inset
                    icon={FileIcon}
                    label={<FormattedMessage {...messages.fieldSourcePath} />}
                  >
                    {canEdit ? (
                      <IssueSourcePathPicker
                        organizationSlug={organizationSlug}
                        projectId={projectId}
                        value={issue.sourcePath}
                        emptyValue={emptyValue}
                        disabled={isSaving}
                        triggerClassName={issuePropertyControlClassName}
                        onChange={(sourcePath) => {
                          if (sourcePath === issue.sourcePath) {
                            return;
                          }
                          updateIssue.mutate({
                            sourcePath,
                            segmentId: null,
                            translationKeyId: null,
                          });
                        }}
                      />
                    ) : (
                      <ReadOnlyValue
                        value={issue.sourcePath}
                        empty={emptyValue}
                        className="truncate px-2"
                      />
                    )}
                  </StatusPanelProperty>

                  {showCustomColumns
                    ? sidebarCustomColumns.map((column) => (
                        <StatusPanelProperty
                          inset
                          key={column.id}
                          icon={resolveIssueSheetColumnIcon(column.icon)}
                          label={column.label}
                        >
                          <IssueCustomColumnField
                            column={column}
                            value={issue.values[column.key]}
                            draft={customColumnDrafts[column.key] ?? ""}
                            emptyValue={emptyValue}
                            disabled={isSaving}
                            readOnly={!canEdit}
                            variant="sidebar"
                            members={assignableMembersQuery.data?.members ?? []}
                            membersLoading={assignableMembersQuery.isLoading}
                            imageUpload={{ organizationSlug, projectId }}
                            onDraftChange={(value) =>
                              draftStore.setCustomColumnDraft(column.key, value)
                            }
                            onCommit={() => saveCustomColumnDraft(column.key)}
                            onChange={(value) => saveCustomColumnValue(column.key, value)}
                          />
                        </StatusPanelProperty>
                      ))
                    : null}
                </StatusPanelProperties>
              </Box>
            </Rows>
          </aside>
        </div>
        <ConfirmDialog
          open={canDelete && canEdit && isDeleteOpen}
          onOpenChange={(open) => {
            draftStore.setDeleteOpen(open);
          }}
          title={<FormattedMessage {...messages.deleteConfirmTitle} />}
          description={<FormattedMessage {...messages.deleteConfirmDescription} />}
          cancelLabel={<FormattedMessage {...messages.deleteCancel} />}
          confirmLabel={<FormattedMessage {...messages.deleteConfirmAction} />}
          icon={TrashIcon}
          destructive
          pending={deleteIssue.isPending}
          onConfirm={() => void confirmDelete()}
        />
      </>
    );
  }),
);
