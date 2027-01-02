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
import { NoValue } from "@/components/ui/no-value";
import { DeleteDialog } from "@/components/ui/delete-dialog";
import { useDoneMark } from "@/components/ui/done-mark";
import { FailureNotice, WithFailureNotice } from "@/components/ui/failure-notice";
import { LoadError } from "@/components/ui/load-error";
import { useId, useRef, useState, type ReactElement, type ReactNode } from "react";
import { observer } from "mobx-react-lite";
import {
  ArrowSquareOutIcon,
  ChatCircleIcon,
  DotsThreeCircleIcon,
  SidebarSimpleIcon,
  TranslateIcon,
} from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Row } from "@/components/ui/layout/row";
import { Box } from "@/components/ui/layout/box";
import { Rows } from "@/components/ui/layout/rows";
import { PageActions } from "@/components/ui/page-actions";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Button } from "@/components/ui/button";
import { useCopy } from "@/components/ui/use-copy";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { SidePanel, useRoomBeside } from "@/components/ui/side-panel";
import {
  StatusPanelProperties,
  StatusPanelProperty,
  StatusPanelTitle,
} from "@/components/ui/status-panel";
import { Textarea } from "@/components/ui/textarea";
import { Text, Title, TypographyP } from "@/components/ui/typography";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import {
  IssueColumnIcon,
  resolveIssueSheetColumnIcon,
} from "@/packages/queries/customizing-columns/issue-column-icon";
import { useIsPhone } from "@/components/ui/use-is-phone";
import { cn } from "@/lib/primitives/cn";

import { IssueCustomColumnField } from "./issue-custom-column-field";
import { IssueMarkdownField } from "./issue-markdown-field";
import { issueMarkdownFieldMessages as markdownFieldMessages } from "./issue-markdown-field.messages";
import { IssueTextConflict } from "./issue-text-conflict";
import { linkKindLabel } from "@/packages/queries/tracking-queries/issue-labels";
import {
  customColumnValueFromIssue,
  isMainContentCustomColumn,
  isSidebarCustomColumn,
} from "./issue-sheet-column-utils";
import { ownerNoteFromIssue } from "./issue-detail-draft-store";
import { issueDetailPanelMessages as messages } from "./issue-detail-panel.messages";
import { issueStatusPanelMessages as statusPanelMessages } from "./issue-status-panel.messages";

import type { AssignableIssueMember } from "@/packages/queries/tracking-queries/issue-assignee-options";
import type { MarkdownImages } from "@/packages/documents/editing-markdown/markdown-editor.types";
import type { IssueDetailIssue } from "./issue-detail";
import type { IssueSheetColumn } from "./issue-sheet-column-types";
import type {
  IssueDetailDraftStore,
  IssueTextChange,
  IssueTextField,
} from "./issue-detail-draft-store";

function ReadOnlyValue({ value }: { value: string | null }) {
  return (
    <TypographyP size="small" tone="content">
      {value?.trim() ? value : <NoValue />}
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

/** A query with its text, the fields a workspace added, the discussion, and a panel beside it. */
export const IssueDetailView = observer(function IssueDetailView({
  issue,
  draftStore,
  canEdit,
  canDelete,
  isSaving,
  showOwnerNote,
  columns,
  columnsError = null,
  members,
  isLoadingMembers = false,
  images,
  sidebarOpen,
  onSidebarOpenChange,
  done,
  failure = null,
  failedField = "",
  onSave,
  onSaveValue,
  deletion,
  banner,
  people,
  contentEditorHref = null,
  contentEditorLink,
  discussion,
  statusPanel,
}: {
  issue: IssueDetailIssue;
  /** What someone has typed and not saved yet. The app creates it, to ask before it is lost. */
  draftStore: IssueDetailDraftStore;
  canEdit: boolean;
  canDelete: boolean;
  isSaving: boolean;
  showOwnerNote: boolean;
  /** The fields a workspace added, in their order. */
  columns: IssueSheetColumn[];
  columnsError?: { onRetry: () => void; isRetrying: boolean } | null;
  members: AssignableIssueMember[];
  isLoadingMembers?: boolean;
  images: MarkdownImages;
  sidebarOpen: boolean;
  onSidebarOpenChange: (open: boolean) => void;
  /** Marks the field that was saved, under the key of the field. */
  done: ReturnType<typeof useDoneMark>;
  /** Why a change was not saved, and the key of the field it was made to. */
  failure?: ReactNode;
  failedField?: string;
  /** With the text that the writer started from, which the server compares. */
  onSave: (changes: IssueTextChange) => void;
  onSaveValue: (columnKey: string, value: unknown) => void;
  deletion: {
    isPending: boolean;
    error: Error | null;
    onConfirm: () => void;
    onReset: () => void;
  };
  /** Says that the query is a duplicate: `IssueDuplicateBanner`. */
  banner?: ReactNode;
  /** Who else has the query open: `HereToo`, beside its number. */
  people?: ReactNode;
  /** Where its string opens in the Content Editor: the main button on a phone. */
  contentEditorHref?: string | null;
  /** The app's own link to `contentEditorHref`, so that the editor opens without a reload. */
  contentEditorLink?: ReactElement;
  /** Who follows the query and what they say: `IssueWatchControl` and `IssueCommentThread`. */
  discussion: ReactNode;
  /** The fields every query has: `IssueStatusPanel`. */
  statusPanel: ReactNode;
}) {
  const intl = useIntl();
  const isPhone = useIsPhone();
  const room = useRoomBeside();
  // Where the panel covers the query, it starts closed, whatever was chosen on a wider screen.
  const [slidesOver, setSlidesOver] = useState(false);
  const panelOpen = room ? sidebarOpen : slidesOver;
  const discussionRef = useRef<HTMLDivElement>(null);
  const writeComment = () => {
    // The last one. The others are replies that someone left open.
    const field = [
      ...(discussionRef.current?.querySelectorAll<HTMLElement>(
        "[data-slot=comment-box] [contenteditable=true]",
      ) ?? []),
    ].at(-1);
    field?.focus({ preventScroll: true });
    field?.scrollIntoView({ block: "center" });
  };
  const { copy } = useCopy();
  const copyIssueId = async (identifier: string) => {
    if (await copy(identifier)) done.show(intl.formatMessage(messages.copiedIssueId), "title");
  };
  const sidebarId = useId();
  const { titleDraft, descriptionDraft, ownerNoteDraft, customColumnDrafts, isDeleteOpen } =
    draftStore;
  const mainColumns = columns.filter(isMainContentCustomColumn);
  const sidebarColumns = columns.filter(isSidebarCustomColumn);
  const failureAt = (field: string) => (failedField === field ? failure : null);
  const sidebarToggleLabel = intl.formatMessage(
    panelOpen ? messages.collapseSidebar : messages.expandSidebar,
  );
  // The side panel shows a plain web link itself.
  const linkKind = issue.linkKind === "url" ? null : issue.linkKind;
  const hasLinkedContext = Boolean(
    issue.translationKeyId || issue.key || issue.sourceText || issue.segmentId || linkKind,
  );

  const saveTitle = () => {
    if (draftStore.suppressAutoSave) {
      return;
    }
    const next = titleDraft.trim();
    if (!next || next === issue.title || draftStore.isChangedMeanwhile(issue, "title")) {
      return;
    }
    onSave(draftStore.textChange("title"));
  };

  const saveDescription = () => {
    if (draftStore.suppressAutoSave) {
      return;
    }
    if (
      descriptionDraft === issue.description ||
      draftStore.isChangedMeanwhile(issue, "description")
    ) {
      return;
    }
    onSave(draftStore.textChange("description"));
  };

  const saveOwnerNote = () => {
    if (draftStore.suppressAutoSave) {
      return;
    }
    const current = ownerNoteFromIssue(issue);
    if (ownerNoteDraft === current) {
      return;
    }
    onSaveValue("owner_note", ownerNoteDraft);
  };

  const saveCustomColumnValue = (columnKey: string, value: unknown) => {
    if (draftStore.suppressAutoSave) {
      return;
    }
    onSaveValue(columnKey, value);
  };

  const saveCustomColumnDraft = (columnKey: string) => {
    if (draftStore.suppressAutoSave) {
      return;
    }
    const draft = draftStore.customColumnDrafts[columnKey];
    if (draft === undefined) {
      return;
    }
    if (draft === customColumnValueFromIssue(issue, columnKey)) {
      return;
    }
    onSaveValue(columnKey, draft);
  };

  const textConflict = (field: IssueTextField) =>
    canEdit ? (
      <IssueTextConflict
        issue={issue}
        draftStore={draftStore}
        field={field}
        disabled={isSaving}
        onSave={onSave}
      />
    ) : null;

  // The other fields are in the side panel, or under the title while that is closed.
  const failedInMain =
    ["title", "description", "owner_note"].includes(failedField) ||
    mainColumns.some(({ key }) => key === failedField);
  const sidebarFailure = failedInMain ? null : failure;

  const facts = (
    <>
      {columnsError ? (
        <LoadError
          size="compact"
          title={<FormattedMessage {...messages.loadColumnsError} />}
          onRetry={columnsError.onRetry}
          retrying={columnsError.isRetrying}
        />
      ) : null}

      {sidebarFailure && !sidebarColumns.some(({ key }) => key === failedField) ? (
        <Box paddingBottom="1u">{sidebarFailure}</Box>
      ) : null}

      <Rows spacing="3u">
        {statusPanel}

        {sidebarColumns.length > 0 ? (
          <Box>
            <StatusPanelTitle>
              <FormattedMessage {...messages.customFields} />
            </StatusPanelTitle>
            <StatusPanelProperties>
              {sidebarColumns.map((column) => (
                <StatusPanelProperty
                  inset
                  key={column.id}
                  icon={resolveIssueSheetColumnIcon(column.icon)}
                  label={column.label}
                >
                  <WithFailureNotice notice={failureAt(column.key)} done={done.markAt(column.key)}>
                    <IssueCustomColumnField
                      column={column}
                      value={issue.values[column.key]}
                      draft={customColumnDrafts[column.key] ?? ""}
                      disabled={isSaving}
                      readOnly={!canEdit}
                      variant="sidebar"
                      members={members}
                      membersLoading={isLoadingMembers}
                      images={images}
                      onDraftChange={(value) => draftStore.setCustomColumnDraft(column.key, value)}
                      onCommit={() => saveCustomColumnDraft(column.key)}
                      onChange={(value) => saveCustomColumnValue(column.key, value)}
                    />
                  </WithFailureNotice>
                </StatusPanelProperty>
              ))}
            </StatusPanelProperties>
          </Box>
        ) : null}
      </Rows>
    </>
  );

  return (
    <>
      <div
        className={cn(
          "grid h-full min-h-0 flex-1 overflow-hidden",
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
          paddingY="2u"
        >
          {banner}
          <Row spacing="1u" alignX="spaceBetween" alignY="center">
            <Row spacing="1u" alignY="center" width="auto">
              <button
                type="button"
                className="touch-area relative font-mono text-xs text-muted-foreground tabular-nums hover:text-foreground"
                onClick={() => void copyIssueId(issue.identifier)}
              >
                {issue.identifier}
              </button>
              {done.markAt("title")}
              {people}
            </Row>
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
                    <DotsThreeCircleIcon />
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
              {isPhone ? null : (
                <Tooltip>
                  <TooltipTrigger
                    render={
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        aria-label={sidebarToggleLabel}
                        aria-expanded={panelOpen}
                        aria-controls={room ? sidebarId : undefined}
                        onClick={() =>
                          room ? onSidebarOpenChange(!sidebarOpen) : setSlidesOver(true)
                        }
                      />
                    }
                  >
                    <SidebarSimpleIcon className="-scale-x-100 rtl:scale-x-100" />
                  </TooltipTrigger>
                  <TooltipContent>{sidebarToggleLabel}</TooltipContent>
                </Tooltip>
              )}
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
              variant="title"
            />
          ) : (
            <Title tagName="h2" typographyRole="section-title" breakBehavior="word">
              {issue.title}
            </Title>
          )}
          {textConflict("title")}
          {failureAt("title") ?? (panelOpen || isPhone ? null : sidebarFailure)}
          {isPhone ? <Box>{facts}</Box> : null}

          <Box position="relative">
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
              images={images}
            />
            {/* In the space under the text, so nothing below it moves. */}
            {done.markAt("description") ? (
              <div className="absolute start-0 top-full -mt-1.5">{done.markAt("description")}</div>
            ) : null}
          </Box>
          {textConflict("description")}
          {failureAt("description")}

          {showOwnerNote ? (
            <Box paddingTop="1u">
              <Box tagName="section" display="grid" spacing="1u" border="top" paddingTop="2u">
                <Row spacing="1u" alignY="center" width="auto">
                  <TypographyP size="small" weight="medium" tone="content">
                    <FormattedMessage {...messages.fieldOwnerNote} />
                  </TypographyP>
                  {done.markAt("owner_note")}
                </Row>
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
                  images={images}
                />
                {failureAt("owner_note")}
              </Box>
            </Box>
          ) : null}

          {mainColumns.length > 0
            ? mainColumns.map((column) => (
                <Box key={column.id} paddingTop="1u">
                  <Box tagName="section" display="grid" spacing="1u" border="top" paddingTop="2u">
                    <TypographyP size="small" weight="medium" tone="content">
                      <Row tagName="span" spacing="0.5u" alignY="center" width="auto">
                        <IssueColumnIcon iconId={column.icon} className="text-muted-foreground" />
                        {column.label}
                        {done.markAt(column.key)}
                      </Row>
                    </TypographyP>
                    <IssueCustomColumnField
                      column={column}
                      value={issue.values[column.key]}
                      draft={customColumnDrafts[column.key] ?? ""}
                      disabled={isSaving}
                      readOnly={!canEdit}
                      variant="main"
                      members={members}
                      membersLoading={isLoadingMembers}
                      images={images}
                      onDraftChange={(value) => draftStore.setCustomColumnDraft(column.key, value)}
                      onCommit={() => saveCustomColumnDraft(column.key)}
                      onChange={(value) => saveCustomColumnValue(column.key, value)}
                    />
                    {failureAt(column.key)}
                  </Box>
                </Box>
              ))
            : null}

          {hasLinkedContext ? (
            <Box paddingTop="1u">
              <Box tagName="section" display="grid" spacing="1.5u" border="top" paddingTop="2u">
                <Row spacing="1u" alignX="spaceBetween" alignY="center" width="auto">
                  <TypographyP size="small" weight="medium" tone="content">
                    <Row tagName="span" spacing="0.5u" alignY="center" width="auto">
                      <ArrowSquareOutIcon className="size-4 text-muted-foreground" />
                      <FormattedMessage {...messages.linkedContext} />
                    </Row>
                  </TypographyP>
                </Row>
                <Box display="grid" spacing="1.5u">
                  {issue.key ? (
                    <LinkedContextRow label={<FormattedMessage {...messages.fieldKey} />}>
                      <ReadOnlyValue value={issue.key} />
                    </LinkedContextRow>
                  ) : null}
                  {issue.segmentId ? (
                    <LinkedContextRow label={<FormattedMessage {...messages.fieldSegmentId} />}>
                      <ReadOnlyValue value={issue.segmentId} />
                    </LinkedContextRow>
                  ) : null}
                  {issue.sourceText ? (
                    <LinkedContextRow label={<FormattedMessage {...messages.fieldSourceText} />}>
                      <ReadOnlyValue value={issue.sourceText} />
                    </LinkedContextRow>
                  ) : null}
                  {linkKind ? (
                    <LinkedContextRow label={<FormattedMessage {...messages.fieldLink} />}>
                      <ReadOnlyValue value={linkKindLabel(intl, linkKind)} />
                    </LinkedContextRow>
                  ) : null}
                </Box>
              </Box>
            </Box>
          ) : null}

          <Box ref={discussionRef} display="flex" flexDirection="column" spacing="1.5u">
            {discussion}
          </Box>
        </Box>

        {isPhone ? null : (
          <SidePanel
            id={sidebarId}
            label={intl.formatMessage(messages.properties)}
            open={panelOpen}
            onClose={() => setSlidesOver(false)}
          >
            {room ? (
              <ScrollArea>
                <Box display="flex" flexDirection="column" spacing="0.5u" padding="2u">
                  {facts}
                </Box>
              </ScrollArea>
            ) : (
              facts
            )}
          </SidePanel>
        )}
      </div>
      {isPhone ? (
        <PageActions>
          <Button type="button" variant="outline" onClick={writeComment}>
            <ChatCircleIcon />
            <FormattedMessage {...messages.comment} />
          </Button>
          {contentEditorHref ? (
            <Button render={contentEditorLink ?? <a href={contentEditorHref} />}>
              <TranslateIcon />
              <FormattedMessage {...statusPanelMessages.openInEditor} />
            </Button>
          ) : null}
        </PageActions>
      ) : null}
      <DeleteDialog
        open={canDelete && canEdit && isDeleteOpen}
        onOpenChange={(open) => {
          draftStore.setDeleteOpen(open);
          if (!open) deletion.onReset();
        }}
        title={
          <FormattedMessage
            {...messages.deleteConfirmTitle}
            values={{ identifier: issue.identifier }}
          />
        }
        description={
          <FormattedMessage
            {...messages.deleteConfirmDescription}
            values={{ title: issue.title }}
          />
        }
        confirmLabel={<FormattedMessage {...messages.deleteConfirmAction} />}
        pending={deletion.isPending}
        failure={
          deletion.error ? (
            <FailureNotice
              title={intl.formatMessage(messages.deleteFailed)}
              reason={deletion.error.message}
            />
          ) : null
        }
        onConfirm={deletion.onConfirm}
      />
    </>
  );
});
