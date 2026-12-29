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
import { ViewToolbarViews } from "@/components/ui/view-toolbar";
import { ListToolbar } from "@/components/ui/list-toolbar";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { FailureNotice, useFailureNotice } from "@/components/ui/failure-notice";
import { ProjectsIcon } from "@/components/ui/app-icons";
import { DeleteDialog, DeleteDialogAffected } from "@/components/ui/delete-dialog";
import { useEffect, useState, type ReactElement, type ReactNode } from "react";
import {
  ArrowCounterClockwiseIcon,
  PencilSimpleIcon,
  PlusIcon,
  TrashIcon,
} from "@phosphor-icons/react";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";
import { toast } from "sonner";

import { RelativeTime } from "@/components/ui/relative-time";
import { RowProblem } from "@/components/ui/row-name";
import { StatusBadge, statusSortValue, type StatusKind } from "@/components/ui/status-badge";
import { TableColumnsMenu } from "@/components/ui/table-columns-menu";
import { useTableLayout } from "@/components/ui/use-table-layout";
import { Button } from "@/components/ui/button";
import { Rows } from "@/components/ui/layout/rows";
import { Text } from "@/components/ui/typography";
import { Row } from "@/components/ui/layout/row";
import { useRemovedRow } from "@/hooks/use-removed-row";
import { useAction } from "@/hooks/use-action";

import { GroupedTable, type GroupedTableColumn } from "@/components/ui/grouped-table";
import { LanguageList } from "@/components/ui/language";
import { NothingFound } from "@/components/ui/nothing-found";
import { SearchMatch, SearchMatchProvider } from "@/components/ui/search-match";
import { matchesWords, wordsMatcher } from "@/components/ui/search-match-ranges";
import { ResourceIdentity } from "@/packages/projects/choosing-project-icons/resource-identity";
import type { GuidelineProject } from "@/packages/guidelines/assigning-guidelines/guideline-projects";
import { GuidelineAlwaysApplySwitch } from "@/packages/guidelines/editing-guidelines/always-apply-switch";
import type { Guideline } from "@/packages/guidelines/editing-guidelines/guideline";
import { guidelineSourceProblem } from "@/packages/guidelines/linking-notion-pages/guideline-source";
import { guidelineSourceMessages } from "@/packages/guidelines/linking-notion-pages/guideline-source.messages";
import { GuidelineSourceLink } from "@/packages/guidelines/linking-notion-pages/guideline-source-summary";

import { guidelineListMessages as messages } from "./guideline-list.messages";
import { GuidelinesEmptyState } from "./guidelines-empty-state";

/** A guideline as the list shows it. */
export type ListedGuideline = Guideline & {
  /** The projects that use it. Null when it applies to every project. */
  linkedProjects: GuidelineProject[] | null;
  /** On a project's page: it was given to this project, so it can be taken away again. */
  canUnassign?: boolean;
};

const guidelineKey = (guideline: ListedGuideline) => guideline.id;

type RenderProjectLink = (project: GuidelineProject, className: string) => ReactNode;

function GuidelineLinkedProjects({
  linkedProjects,
  renderProjectLink,
}: {
  linkedProjects: GuidelineProject[] | null;
  renderProjectLink: RenderProjectLink;
}) {
  if (linkedProjects === null) {
    return <FormattedMessage {...messages.allProjects} />;
  }
  if (linkedProjects.length === 0) {
    return <FormattedMessage {...messages.noProjects} />;
  }
  return (
    <>
      {linkedProjects.map((project, index) => (
        <Text tagName="span" size="inherit" key={project.id}>
          {index > 0 ? ", " : null}
          {renderProjectLink(project, "underline underline-offset-2")}
        </Text>
      ))}
    </>
  );
}

function errorMessage(code: string | null): MessageDescriptor {
  switch (code) {
    case "no_text":
      return messages.errorNoText;
    case "ai_disabled":
      return messages.errorAiDisabled;
    case "unsupported_format":
      return messages.errorUnsupported;
    case "too_large":
      return messages.errorTooLarge;
    case "encrypted":
      return messages.errorEncrypted;
    case "malformed":
      return messages.errorMalformed;
    case "guideline_ingest_enqueue_failed":
      return messages.errorEnqueueRetrying;
    default:
      return messages.errorGeneric;
  }
}

const GUIDELINE_STATUS_KINDS = {
  ready: "done",
  processing: "running",
  failed: "failed",
} as const satisfies Record<Guideline["status"], StatusKind>;

function GuidelineStatusBadge({ status }: { status: Guideline["status"] }) {
  return (
    <StatusBadge status={GUIDELINE_STATUS_KINDS[status]}>
      <FormattedMessage {...messages[status]} />
    </StatusBadge>
  );
}

/** What is wrong with a guideline, or when its page was last read. */
function GuidelineDetail({
  guideline: { status, errorCode, source, truncated },
}: {
  guideline: ListedGuideline;
}) {
  const intl = useIntl();
  if (status === "failed") {
    return (
      <RowProblem>
        <FormattedMessage {...errorMessage(errorCode)} />
      </RowProblem>
    );
  }
  if (source?.errorCode) {
    return <RowProblem>{guidelineSourceProblem(source.errorCode, intl)}</RowProblem>;
  }
  if (source?.incomplete || truncated) {
    return (
      <RowProblem tone="warning">
        <FormattedMessage
          {...(source?.incomplete ? guidelineSourceMessages.incomplete : messages.truncated)}
        />
      </RowProblem>
    );
  }
  return source ? (
    <FormattedMessage
      {...guidelineSourceMessages.lastChecked}
      values={{ time: <RelativeTime inSentence value={source.checkedAt} /> }}
    />
  ) : null;
}

function GuidelineAlwaysApply({
  guideline,
  mark,
  onAlwaysApplyChange,
  onStart,
  onFailure,
  onSaved,
}: {
  guideline: ListedGuideline;
  /** "Saved", beside the switch. */
  mark: ReactNode;
  onAlwaysApplyChange: (guidelineId: string, alwaysApply: boolean) => Promise<void>;
  onStart: () => void;
  /** Shows what failed under the row. */
  onFailure: (title: string, error: unknown) => void;
  onSaved: () => void;
}) {
  const intl = useIntl();
  const changeAlwaysApply = useAction({
    onStart,
    run: (alwaysApply: boolean) => onAlwaysApplyChange(guideline.id, alwaysApply),
    onDone: onSaved,
    onFail: (_alwaysApply, error) => onFailure(intl.formatMessage(messages.updateFailed), error),
  });
  return (
    <GuidelineAlwaysApplySwitch
      label={intl.formatMessage(messages.alwaysApply)}
      hideLabel
      checked={changeAlwaysApply.input ?? guideline.mandatory}
      disabled={changeAlwaysApply.isPending || guideline.status === "failed"}
      mark={mark}
      onCheckedChange={changeAlwaysApply.start}
    />
  );
}

function GuidelineActions({
  guideline,
  onUnassign,
  onDelete,
  onEdit,
  onStart,
  onFailure,
  onUnassigned,
  onDeleted,
}: {
  guideline: ListedGuideline;
  onUnassign: (guidelineId: string) => Promise<void>;
  onDelete: (guidelineId: string) => Promise<void>;
  onEdit: () => void;
  onStart: () => void;
  /** Shows what failed under the row. */
  onFailure: (title: string, error: unknown) => void;
  onUnassigned: () => void;
  onDeleted: () => void;
}) {
  const intl = useIntl();
  const [deleteFailed, setDeleteFailed] = useState(false);
  const remove = useAction({
    onStart: () => setDeleteFailed(false),
    run: () => onDelete(guideline.id),
    onDone: onDeleted,
    onFail: () => setDeleteFailed(true),
  });
  const unassign = useAction({
    onStart,
    run: () => onUnassign(guideline.id),
    onDone: onUnassigned,
    onFail: (_input, error) => onFailure(intl.formatMessage(messages.unassignFailed), error),
  });

  if (guideline.canUnassign) {
    return (
      <Row spacing="0.5u" alignX="end">
        <Button
          type="button"
          variant="ghost"
          size="xs"
          disabled={unassign.isPending}
          onClick={() => unassign.start(undefined)}
        >
          <FormattedMessage {...messages.unassignFromProject} />
        </Button>
      </Row>
    );
  }

  return (
    <Row spacing="0.5u" alignX="end" alignY="center">
      <Button
        type="button"
        variant="ghost"
        size="icon-xs"
        aria-label={intl.formatMessage(messages.edit)}
        onClick={onEdit}
      >
        <PencilSimpleIcon />
      </Button>
      <DeleteDialog
        trigger={
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label={intl.formatMessage(messages.delete)}
            disabled={remove.isPending}
          >
            <TrashIcon />
          </Button>
        }
        title={<FormattedMessage {...messages.deleteTitle} values={{ title: guideline.title }} />}
        description={<FormattedMessage {...messages.deleteBody} />}
        confirmLabel={<FormattedMessage {...messages.deleteConfirm} />}
        pending={remove.isPending}
        failure={
          deleteFailed ? <FailureNotice title={intl.formatMessage(messages.deleteFailed)} /> : null
        }
        onOpenChange={(open) => {
          if (!open) setDeleteFailed(false);
        }}
        onConfirm={() => remove.start(undefined)}
      >
        {guideline.linkedProjects?.length === 0 ? null : (
          <DeleteDialogAffected
            title={
              guideline.linkedProjects === null ? (
                <FormattedMessage {...messages.deleteAllProjects} />
              ) : (
                <FormattedMessage
                  {...messages.deleteProjects}
                  values={{ count: guideline.linkedProjects.length }}
                />
              )
            }
            items={guideline.linkedProjects ?? []}
            icon={ProjectsIcon}
          />
        )}
      </DeleteDialog>
    </Row>
  );
}

/**
 * The guidelines of the workspace or of one project, with search and views. Where nothing was
 * added yet, it explains what guidelines are for.
 */
export function GuidelineList({
  guidelines,
  state,
  emptyReason = "none",
  inProject,
  canUpdate,
  showActions,
  addLink,
  renderGuidelineLink,
  renderProjectLink,
  renderEditDialog,
  renderPicker,
  onAlwaysApplyChange,
  onDelete,
  onUnassign,
  onAssign,
  takeAdded,
}: {
  guidelines: ListedGuideline[];
  state: {
    loading: boolean;
    /** Why they could not be loaded. */
    error: Error | null;
    onRetry: () => void;
    /** Nothing is on its way, so the list has what was just added. */
    upToDate: boolean;
  };
  /**
   * Why a project's list is empty: there are none, none are for this project, or none are yet but
   * some can be assigned.
   */
  emptyReason?: "none" | "not-for-project" | "assignable";
  /** Shows the list of one project. */
  inProject: boolean;
  /** Change, edit and delete guidelines. */
  canUpdate: boolean;
  /** People who only assign guidelines have the column of buttons too. */
  showActions: boolean;
  /** Leads to where people add a guideline. Leave it out for people who can't. */
  addLink?: ReactElement;
  /** The title, which leads to the guideline. */
  renderGuidelineLink: (guideline: ListedGuideline) => ReactNode;
  renderProjectLink: RenderProjectLink;
  /** The dialog behind Edit, as a `GuidelineTextDialog`. */
  renderEditDialog?: (options: {
    guideline: ListedGuideline | null;
    onOpenChange: (open: boolean) => void;
    onSaved: (guidelineId: string) => void;
  }) => ReactNode;
  /** Gives more guidelines to the project, as a `GuidelinePicker`. */
  renderPicker?: (options: {
    placement: "footer" | "inline";
    onAssigned: (guidelineId: string) => void;
  }) => ReactNode;
  /** Over once the list shows what was saved, like `onAssign`. */
  onAlwaysApplyChange: (guidelineId: string, alwaysApply: boolean) => Promise<void>;
  /** Over once it is saved, so the row can say so before it is gone from `guidelines`. */
  onDelete: (guidelineId: string) => Promise<void>;
  onUnassign: (guidelineId: string) => Promise<void>;
  /** Undoes `onUnassign`. */
  onAssign: (guidelineId: string) => Promise<void>;
  /** The guidelines that people just added on another page, once: the next call finds none. */
  takeAdded: () => string[];
}) {
  const intl = useIntl();
  const [search, setSearch] = useState("");
  const [listView, setListView] = useState("all");
  const [editing, setEditing] = useState<ListedGuideline | null>(null);
  const failure = useFailureNotice();
  const [failedId, setFailedId] = useState<string | null>(null);
  const isSuccess = !state.loading && !state.error;

  const searchText = search.trim().toLocaleLowerCase(intl.locale);
  const items = guidelines.filter(
    (guideline) =>
      (listView === "all" || guideline.status === listView) &&
      matchesWords(search, [guideline.title, guideline.source?.title ?? guideline.filename]),
  );
  const done = useDoneMark();
  /** The removed row that can come back, unlike a deleted one. */
  const [unassignedId, setUnassignedId] = useState<string | null>(null);
  const removed = useRemovedRow(items, guidelineKey, `${listView}:${searchText}`);

  // People come here from the page where they added a guideline.
  const isFresh = isSuccess && state.upToDate;
  useEffect(() => {
    if (!isFresh) return;
    const added = takeAdded();
    if (added.length === 0) return;
    if (added.some((id) => items.some((guideline) => guideline.id === id))) {
      done.show(intl.formatMessage(doneMarkMessages.added), added);
    } else {
      // oxlint-disable-next-line hyperlocalise/no-success-toast -- A search or a filter hides the new guideline.
      toast.success(intl.formatMessage(messages.addedOutOfView));
    }
  }, [done, intl, isFresh, items, takeAdded]);

  const showAssigned = (guidelineId: string) => {
    if (removed.markAt(guidelineId)) removed.clear();
    done.show(intl.formatMessage(doneMarkMessages.added), guidelineId);
  };
  const showFailure = (guidelineId: string, title: string, error: unknown) => {
    setFailedId(guidelineId);
    failure.show(title, error);
  };
  const assignAgain = useAction({
    onStart: failure.clear,
    run: onAssign,
    onDone: (_result, guidelineId) => {
      removed.clear();
      done.show(intl.formatMessage(doneMarkMessages.restored), guidelineId);
    },
    onFail: (guidelineId, error) =>
      showFailure(guidelineId, intl.formatMessage(messages.restoreFailed), error),
  });

  const firstRunLink =
    isSuccess && !removed.hasRemoved && !inProject && guidelines.length === 0 ? addLink : undefined;
  const title = intl.formatMessage(messages.title);
  const table = useTableLayout("guidelines");
  const columns: GroupedTableColumn<ListedGuideline>[] = [
    {
      id: "name",
      label: intl.formatMessage(messages.nameColumn),
      primary: true,
      sortValue: (guideline) => guideline.title,
      cell: (guideline) => {
        const removedMark = removed.markAt(guideline.id);
        return (
          <ResourceIdentity
            id={guideline.id}
            kind="guideline"
            name={
              removedMark ? <SearchMatch text={guideline.title} /> : renderGuidelineLink(guideline)
            }
            mark={removedMark ?? done.markAt(guideline.id)}
            description={<GuidelineDetail guideline={guideline} />}
          />
        );
      },
    },
    {
      id: "status",
      label: intl.formatMessage(messages.statusColumn),
      kind: "status",
      width: "narrow",
      sortValue: (guideline) => statusSortValue(GUIDELINE_STATUS_KINDS[guideline.status]),
      cell: (guideline) => <GuidelineStatusBadge status={guideline.status} />,
    },
    {
      id: "source",
      label: intl.formatMessage(messages.sourceColumn),
      width: "compact",
      sortValue: (guideline) => guideline.source?.title ?? guideline.filename,
      cell: (guideline) =>
        guideline.source ? <GuidelineSourceLink source={guideline.source} /> : guideline.filename,
    },
    {
      id: "locales",
      label: intl.formatMessage(messages.localesColumn),
      width: "compact",
      kind: "number",
      sortValue: (guideline) => guideline.locales.length,
      cell: (guideline) => (
        <LanguageList
          locales={guideline.locales}
          show="code"
          limit={2}
          empty={<FormattedMessage {...messages.allLocales} />}
        />
      ),
    },
    {
      id: "projects",
      label: intl.formatMessage(messages.projectsColumn),
      width: "compact",
      sortValue: (guideline) => guideline.linkedProjects?.[0]?.name,
      cell: (guideline) => (
        <GuidelineLinkedProjects
          linkedProjects={guideline.linkedProjects}
          renderProjectLink={renderProjectLink}
        />
      ),
    },
    {
      id: "characters",
      label: intl.formatMessage(messages.charactersColumn),
      numeric: true,
      width: "narrow",
      sortValue: (guideline) => (guideline.status === "ready" ? guideline.characterCount : null),
      cell: (guideline) =>
        guideline.status === "ready" ? intl.formatNumber(guideline.characterCount) : null,
    },
  ];
  if (canUpdate) {
    columns.push({
      id: "always-apply",
      label: intl.formatMessage(messages.alwaysApply),
      width: "narrow",
      cell: (guideline) =>
        removed.markAt(guideline.id) || guideline.canUnassign ? (
          <></>
        ) : (
          <GuidelineAlwaysApply
            guideline={guideline}
            mark={done.markAt(`${guideline.id}:always-apply`)}
            onAlwaysApplyChange={onAlwaysApplyChange}
            onStart={failure.clear}
            onFailure={(title, error) => showFailure(guideline.id, title, error)}
            onSaved={() =>
              done.show(intl.formatMessage(doneMarkMessages.saved), `${guideline.id}:always-apply`)
            }
          />
        ),
    });
  }
  if (showActions) {
    columns.push({
      id: "actions",
      label: intl.formatMessage(messages.actionsColumn),
      actions: true,
      width: "compact",
      align: "end",
      overflow: "wrap",
      cell: (guideline) => {
        const isUnassigned = unassignedId === guideline.id;
        if (removed.markAt(guideline.id)) {
          return isUnassigned ? (
            <Row spacing="0.5u" alignX="end">
              <Button
                type="button"
                variant="ghost"
                size="xs"
                // It takes the place of the button that was just pressed.
                autoFocus
                pending={assignAgain.isPending}
                aria-label={intl.formatMessage(messages.undoUnassign, { title: guideline.title })}
                onClick={() => assignAgain.start(guideline.id)}
              >
                <ArrowCounterClockwiseIcon />
                <FormattedMessage {...doneMarkMessages.undo} />
              </Button>
            </Row>
          ) : (
            // No empty-value dash in a row that is gone.
            <></>
          );
        }
        return canUpdate || guideline.canUnassign ? (
          <GuidelineActions
            guideline={guideline}
            onUnassign={onUnassign}
            onDelete={onDelete}
            onEdit={() => setEditing(guideline)}
            onUnassigned={() => {
              setUnassignedId(guideline.id);
              removed.remove(guideline, intl.formatMessage(doneMarkMessages.removed), {
                canUndo: true,
              });
            }}
            onDeleted={() => {
              setUnassignedId(null);
              removed.remove(guideline, intl.formatMessage(doneMarkMessages.deleted));
            }}
            onStart={failure.clear}
            onFailure={(title, error) => showFailure(guideline.id, title, error)}
          />
        ) : null;
      },
    });
  }

  return (
    <SearchMatchProvider matcher={wordsMatcher(search)}>
      <Rows tagName="section" spacing="3u">
        <ListToolbar
          title={title}
          views={
            firstRunLink ? undefined : (
              <ViewToolbarViews
                views={[
                  { id: "all", kind: "system", label: intl.formatMessage(messages.viewAll) },
                  { id: "ready", kind: "system", label: intl.formatMessage(messages.ready) },
                  {
                    id: "processing",
                    kind: "system",
                    label: intl.formatMessage(messages.processing),
                  },
                  { id: "failed", kind: "system", label: intl.formatMessage(messages.failed) },
                ]}
                selectedViewId={listView}
                onSelectView={setListView}
              />
            )
          }
          search={
            firstRunLink
              ? undefined
              : {
                  value: search,
                  onChange: setSearch,
                  placeholder: intl.formatMessage(messages.searchPlaceholder),
                }
          }
          controls={firstRunLink ? null : <TableColumnsMenu columns={columns} table={table} />}
          actions={
            addLink && !firstRunLink ? (
              <Button size="sm" render={addLink}>
                <PlusIcon data-icon="inline-start" />
                <FormattedMessage {...messages.addSources} />
              </Button>
            ) : undefined
          }
        />
        {firstRunLink ? (
          <GuidelinesEmptyState addLink={firstRunLink} />
        ) : (
          <GroupedTable
            ariaLabel={title}
            columns={columns}
            table={table}
            getRowId={(guideline) => guideline.id}
            isNewRow={(guideline) =>
              done.labelAt(guideline.id) === intl.formatMessage(doneMarkMessages.added)
            }
            rowFailure={(guideline) => (guideline.id === failedId ? failure.notice : null)}
            things="guidelines"
            showGroupHeaders={false}
            groups={[
              {
                id: "guidelines",
                title,
                count: items.length,
                items: isSuccess ? removed.rows : [],
                query: {
                  isLoading: state.loading,
                  isError: state.error !== null,
                  isSuccess,
                  error: state.error,
                  refetch: state.onRetry,
                },
                emptyTitle: intl.formatMessage(
                  emptyReason === "assignable"
                    ? messages.emptyProjectAssignableTitle
                    : emptyReason === "not-for-project"
                      ? messages.emptyProjectTitle
                      : messages.emptyTitle,
                ),
                emptyDescription: intl.formatMessage(
                  emptyReason === "assignable"
                    ? messages.emptyProjectAssignableDescription
                    : emptyReason === "not-for-project"
                      ? messages.emptyProjectDescription
                      : messages.emptyDescription,
                ),
                isFiltered: Boolean(searchText),
                noResults: (
                  <NothingFound
                    things="guidelines"
                    size="compact"
                    query={search}
                    onClearSearch={() => setSearch("")}
                  />
                ),
                emptyAction:
                  emptyReason === "assignable"
                    ? renderPicker?.({ placement: "inline", onAssigned: showAssigned })
                    : null,
              },
            ]}
          />
        )}
        {renderEditDialog?.({
          guideline: editing,
          onOpenChange: (open) => {
            if (!open) setEditing(null);
          },
          onSaved: (guidelineId) =>
            done.show(intl.formatMessage(doneMarkMessages.saved), guidelineId),
        })}
        {isSuccess && (guidelines.length > 0 || removed.hasRemoved)
          ? renderPicker?.({ placement: "footer", onAssigned: showAssigned })
          : null}
      </Rows>
    </SearchMatchProvider>
  );
}
