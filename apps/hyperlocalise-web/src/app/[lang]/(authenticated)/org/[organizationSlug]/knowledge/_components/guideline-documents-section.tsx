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
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { FailureNotice, useFailureNotice } from "@/components/ui/failure-notice";
import { ProjectsIcon } from "@/components/ui/app-icons";
import { DeleteDialog, DeleteDialogAffected } from "@/components/ui/delete-dialog";
import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowCounterClockwiseIcon,
  PencilSimpleIcon,
  PlusIcon,
  TrashIcon,
} from "@phosphor-icons/react";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";
import { toast } from "sonner";

import { buildOrganizationPath, buildProjectPath } from "@/components/app-shell/navigation-config";
import { GuidelineSourceSummary } from "@/components/guideline-source/guideline-source";

import { StatusBadge } from "@/components/ui/status-badge";
import { Button } from "@/components/ui/button";
import { WorkspaceListHeader, workspaceListViewMessages } from "@/components/workspace-list-header";
import { Rows } from "@/components/ui/layout/rows";
import { Text } from "@/components/ui/typography";
import { Row } from "@/components/ui/layout/row";
import { useRemovedRow } from "@/hooks/use-removed-row";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import {
  guidelineDocumentLocales,
  type GuidelineDocument,
} from "@/lib/go-svc/go-svc-guidelines-api";
import type { GoSvcClient } from "@/lib/go-svc/go-svc-client";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";

import { GroupedTable, type GroupedTableColumn } from "@/components/ui/grouped-table";
import { LanguageList } from "@/components/ui/language";
import { ResourceIdentity } from "@/packages/projects/choosing-project-icons/resource-identity";
import { knowledgePageViewMessages } from "./knowledge-page-view.messages";
import { GuidelineAlwaysApplySwitch } from "./guideline-always-apply-switch";
import { guidelineDocumentAssignmentsQueryKey } from "./guideline-document-assignments";
import {
  GUIDELINE_INGEST_ENQUEUE_FAILED,
  guidelineDocumentDisplayStatus,
  guidelineDocumentsQueryKey,
  guidelineDocumentsRefetchInterval,
  takeAddedGuidelines,
} from "./guideline-documents";
import { guidelineDocumentsSectionMessages as messages } from "./guideline-documents-section.messages";
import {
  assignableGuidelinesForProject,
  GuidelineProjectDocumentPicker,
} from "./guideline-project-document-picker";
import { filterProjectVisibleGuidelineDocuments } from "./guideline-project-visible-documents";
import { GuidelineTextDocumentDialog } from "./guideline-text-document-dialog";
import { GuidelinesEmptyState } from "./guidelines-empty-state";

const guidelineKey = (document: GuidelineDocument) => document.id;

type GuidelineLinkedProject = { projectId: string; projectName: string };

function GuidelineLinkedProjects({
  organizationSlug,
  linkedProjects,
}: {
  organizationSlug: string;
  linkedProjects: GuidelineLinkedProject[] | null;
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
        <Text tagName="span" size="inherit" key={project.projectId}>
          {index > 0 ? ", " : null}
          <Link
            href={buildProjectPath(organizationSlug, project.projectId)}
            className="underline underline-offset-2"
          >
            {project.projectName}
          </Link>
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
    case GUIDELINE_INGEST_ENQUEUE_FAILED:
      return messages.errorEnqueueRetrying;
    default:
      return messages.errorGeneric;
  }
}

function GuidelineStatusBadge({ status }: { status: GuidelineDocument["status"] }) {
  const message =
    status === "ready"
      ? messages.ready
      : status === "failed"
        ? messages.failed
        : messages.processing;
  return (
    <StatusBadge status={status === "ready" ? "done" : status === "failed" ? "failed" : "running"}>
      <FormattedMessage {...message} />
    </StatusBadge>
  );
}

function GuidelineDocumentActions({
  client,
  organizationSlug,
  projectId,
  document,
  linkedProjects,
  showProjectUnassign,
  alwaysApplyMark,
  onEdit,
  onStart,
  onFailure,
  onAlwaysApplySaved,
  onUnassigned,
  onDeleted,
}: {
  client: GoSvcClient;
  organizationSlug: string;
  projectId?: string;
  document: GuidelineDocument;
  /** Null when it applies to every project. */
  linkedProjects: GuidelineLinkedProject[] | null;
  showProjectUnassign: boolean;
  onEdit: (document: GuidelineDocument) => void;
  onStart: () => void;
  /** Shows what failed under the row. */
  onFailure: (title: string, error: Error) => void;
  /** "Saved", in place of the switch's label. */
  alwaysApplyMark: ReactNode;
  onAlwaysApplySaved: () => void;
  onUnassigned: () => void;
  onDeleted: () => void;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const queryKey = guidelineDocumentsQueryKey(organizationSlug, projectId);

  const updateMandatory = useMutation({
    onMutate: onStart,
    mutationFn: (mandatory: boolean) =>
      client.guidelines.updateDocument(organizationSlug, document.id, { mandatory }, projectId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey });
      onAlwaysApplySaved();
    },
    onError: (error) => {
      onFailure(intl.formatMessage(messages.updateFailed), error);
      void queryClient.invalidateQueries({ queryKey });
    },
  });
  const remove = useMutation({
    mutationFn: () => client.guidelines.deleteDocument(organizationSlug, document.id, projectId),
    onSuccess: onDeleted,
    onSettled: () => queryClient.invalidateQueries({ queryKey }),
  });
  const unassignFromProject = useMutation({
    onMutate: onStart,
    mutationFn: async () => {
      if (!projectId) {
        return;
      }
      await client.guidelines.detachDocumentProject(organizationSlug, document.id, projectId);
    },
    onSuccess: onUnassigned,
    onError: (error) => onFailure(intl.formatMessage(messages.unassignFailed), error),
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey });
      void queryClient.invalidateQueries({
        queryKey: guidelineDocumentAssignmentsQueryKey(organizationSlug),
      });
    },
  });

  const mandatory = updateMandatory.isPending
    ? (updateMandatory.variables ?? document.mandatory)
    : document.mandatory;
  if (showProjectUnassign) {
    return (
      <Row spacing="0.5u" alignX="end">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={unassignFromProject.isPending}
          onClick={() => unassignFromProject.mutate()}
        >
          <FormattedMessage {...messages.unassignFromProject} />
        </Button>
      </Row>
    );
  }

  return (
    <Row spacing="0.5u" alignX="end" alignY="center" wrap="wrap">
      <GuidelineAlwaysApplySwitch
        label={intl.formatMessage(messages.alwaysApply)}
        size="xsmall"
        checked={mandatory}
        disabled={updateMandatory.isPending || document.status === "failed"}
        mark={alwaysApplyMark}
        onCheckedChange={(checked) => updateMandatory.mutate(checked)}
      />
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        aria-label={intl.formatMessage(messages.edit)}
        onClick={() => onEdit(document)}
      >
        <PencilSimpleIcon />
      </Button>
      <DeleteDialog
        trigger={
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={intl.formatMessage(messages.delete)}
            disabled={remove.isPending}
          >
            <TrashIcon />
          </Button>
        }
        title={<FormattedMessage {...messages.deleteTitle} values={{ title: document.title }} />}
        description={<FormattedMessage {...messages.deleteBody} />}
        confirmLabel={<FormattedMessage {...messages.deleteConfirm} />}
        pending={remove.isPending}
        failure={
          remove.isError ? (
            <FailureNotice title={intl.formatMessage(messages.deleteFailed)} />
          ) : null
        }
        onOpenChange={(open) => {
          if (!open) remove.reset();
        }}
        onConfirm={() => remove.mutate()}
      >
        {linkedProjects?.length === 0 ? null : (
          <DeleteDialogAffected
            title={
              linkedProjects === null ? (
                <FormattedMessage {...messages.deleteAllProjects} />
              ) : (
                <FormattedMessage
                  {...messages.deleteProjects}
                  values={{ count: linkedProjects.length }}
                />
              )
            }
            items={(linkedProjects ?? []).map(({ projectId, projectName }) => ({
              id: projectId,
              name: projectName,
            }))}
            icon={ProjectsIcon}
          />
        )}
      </DeleteDialog>
    </Row>
  );
}

function ProjectGuidelineAssign({
  organizationSlug,
  projectId,
  enabled,
  placement,
  onAssigned,
}: {
  organizationSlug: string;
  projectId: string;
  enabled: boolean;
  placement: "footer" | "inline";
  onAssigned: (documentId: string) => void;
}) {
  if (!enabled) {
    return null;
  }
  return (
    <GuidelineProjectDocumentPicker
      organizationSlug={organizationSlug}
      projectId={projectId}
      placement={placement}
      onAssigned={onAssigned}
    />
  );
}

export function GuidelineDocumentsSection({
  organizationSlug,
  projectId,
  canUpdate,
  canAssignGuideline,
  createGuidelineHref,
}: {
  organizationSlug: string;
  projectId?: string;
  canUpdate: boolean;
  /** Project page: attach existing org guidelines to this project (workspace writers). */
  canAssignGuideline?: boolean;
  /** When set, the empty list shows a link to the upload page (org writers and project pages). */
  createGuidelineHref?: string;
}) {
  const { client, loading } = useGoSvcClient();
  const intl = useIntl();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [listView, setListView] = useState("all");
  const [editingDocument, setEditingDocument] = useState<GuidelineDocument | null>(null);
  const failure = useFailureNotice();
  const [failedDocumentId, setFailedDocumentId] = useState<string | null>(null);
  const query = useQuery({
    queryKey: guidelineDocumentsQueryKey(organizationSlug, projectId),
    enabled: !loading,
    queryFn: ({ signal }) =>
      client.guidelines.listDocuments(organizationSlug, projectId, { signal }),
    refetchInterval: (current) => guidelineDocumentsRefetchInterval(current.state.data),
  });
  // Project views filter server-side (?project= keeps global + assigned docs).
  // The client-side check below stays as a backup for cached unfiltered data.
  // Assignments and project names are always loaded so each row can show its
  // linked projects. The query keys match the assignments section so
  // observers share cache.
  const assignmentsQuery = useQuery({
    queryKey: ["guideline-document-assignments", organizationSlug],
    enabled: !loading,
    queryFn: ({ signal }) =>
      client.guidelines.listAllDocumentAssignments(organizationSlug, { signal }),
  });
  const projectsQuery = useQuery({
    queryKey: ["guideline-assignment-projects", organizationSlug],
    enabled: !loading,
    queryFn: ({ signal }) => client.project.list(organizationSlug, { signal }),
  });
  const orgDocumentsQuery = useQuery({
    queryKey: guidelineDocumentsQueryKey(organizationSlug),
    enabled: !loading && projectId != null,
    queryFn: ({ signal }) =>
      client.guidelines.listDocuments(organizationSlug, undefined, { signal }),
  });

  const assignmentsReady = assignmentsQuery.isSuccess;
  const waitingForProjectAssignments = projectId != null && assignmentsQuery.isPending;
  const waitingForOrgDocuments = projectId != null && orgDocumentsQuery.isPending;
  const projectListFailed =
    projectId != null && (assignmentsQuery.isError || orgDocumentsQuery.isError);

  const isLoading =
    loading || query.isPending || waitingForProjectAssignments || waitingForOrgDocuments;
  const isError = query.isError || projectListFailed;
  const isSuccess = query.isSuccess && !isLoading && !isError;
  const assignedIdsByDocument = new Map(
    (assignmentsQuery.data?.assignments ?? []).map((entry) => [entry.documentId, entry.projectIds]),
  );
  const projectNames = new Map(
    (projectsQuery.data?.projects ?? []).map((project) => [project.id, project.name]),
  );
  // Null marks a document that applies to every project; otherwise the
  // linked project names (falling back to ids while names load).
  const linkedProjectsFor = (document: GuidelineDocument): GuidelineLinkedProject[] | null => {
    if (document.isGlobal) return null;
    return (assignedIdsByDocument.get(document.id) ?? []).map((id) => ({
      projectId: id,
      projectName: projectNames.get(id) ?? id,
    }));
  };
  const visibleDocuments =
    projectId == null
      ? (query.data ?? [])
      : filterProjectVisibleGuidelineDocuments(
          query.data ?? [],
          projectId,
          assignedIdsByDocument,
          assignmentsReady,
        );
  const projectScoped =
    projectId != null && visibleDocuments.length === 0 && (query.data?.length ?? 0) > 0;
  const assignableToProjectCount =
    projectId && assignmentsReady
      ? assignableGuidelinesForProject(
          orgDocumentsQuery.data ?? [],
          assignedIdsByDocument,
          projectId,
        ).length
      : 0;
  const showAssignEmpty = Boolean(
    projectId &&
    canAssignGuideline &&
    visibleDocuments.length === 0 &&
    assignableToProjectCount > 0,
  );

  const searchText = search.trim().toLocaleLowerCase(intl.locale);
  const items = visibleDocuments.filter(
    (document) =>
      (listView === "all" || guidelineDocumentDisplayStatus(document) === listView) &&
      [document.title, document.source?.title ?? document.filename].some((value) =>
        value.toLocaleLowerCase(intl.locale).includes(searchText),
      ),
  );
  const done = useDoneMark();
  /** The removed row that can come back, unlike a deleted one. */
  const [unassignedId, setUnassignedId] = useState<string | null>(null);
  const removed = useRemovedRow(items, guidelineKey, `${listView}:${searchText}`);

  // People come here from the page where they added a guideline.
  const isFresh = isSuccess && !query.isFetching && !assignmentsQuery.isFetching;
  useEffect(() => {
    if (!isFresh) return;
    const added = takeAddedGuidelines(queryClient, organizationSlug);
    if (added.length === 0) return;
    if (added.some((id) => items.some((document) => document.id === id))) {
      done.show(intl.formatMessage(doneMarkMessages.added), added);
    } else {
      toast.success(intl.formatMessage(messages.addedOutOfView));
    }
  }, [done, intl, isFresh, items, organizationSlug, queryClient]);

  const showAssigned = (documentId: string) => {
    if (removed.markAt(documentId)) removed.clear();
    done.show(intl.formatMessage(doneMarkMessages.added), documentId);
  };
  const assignAgain = useMutation({
    onMutate: failure.clear,
    mutationFn: async (documentId: string) => {
      if (projectId) {
        await client.guidelines.attachDocumentProject(organizationSlug, documentId, projectId);
      }
    },
    onSuccess: async (_data, documentId) => {
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: guidelineDocumentsQueryKey(organizationSlug, projectId),
        }),
        queryClient.invalidateQueries({
          queryKey: guidelineDocumentAssignmentsQueryKey(organizationSlug),
        }),
      ]);
      removed.clear();
      done.show(intl.formatMessage(doneMarkMessages.restored), documentId);
    },
    onError: (error, documentId) => {
      setFailedDocumentId(documentId);
      failure.show(intl.formatMessage(messages.restoreFailed), goSvcErrorMessage(error, ""));
    },
  });

  const showFirstRun =
    isSuccess &&
    !removed.hasRemoved &&
    projectId == null &&
    visibleDocuments.length === 0 &&
    createGuidelineHref;
  const title = intl.formatMessage(messages.title);
  const columns: GroupedTableColumn<GuidelineDocument>[] = [
    {
      id: "name",
      label: intl.formatMessage(messages.nameColumn),
      primary: true,
      cell: (document) => {
        const path = `knowledge/${encodeURIComponent(document.id)}`;
        const href = projectId
          ? buildProjectPath(organizationSlug, projectId, path)
          : buildOrganizationPath(organizationSlug, path);
        const mark = removed.markAt(document.id) ?? done.markAt(document.id);
        return (
          <ResourceIdentity
            id={document.id}
            kind="guideline"
            name={
              removed.markAt(document.id) ? (
                document.title
              ) : (
                <Link href={href}>{document.title}</Link>
              )
            }
            description={mark || document.source ? undefined : document.filename}
          >
            {/* In place of the file, because the column has no room beside the name. */}
            {mark ?? (document.source ? <GuidelineSourceSummary source={document.source} /> : null)}
            {document.status === "failed" ? (
              <p className="text-xs font-normal whitespace-normal text-destructive">
                <FormattedMessage {...errorMessage(document.errorCode)} />
              </p>
            ) : null}
            {document.status === "ready" && document.indexed ? (
              <p className="text-xs font-normal whitespace-normal text-muted-foreground">
                <FormattedMessage
                  {...messages.characters}
                  values={{ count: document.characterCount }}
                />
                {document.truncated ? (
                  <>
                    {" "}
                    · <FormattedMessage {...messages.truncated} />
                  </>
                ) : null}
              </p>
            ) : null}
          </ResourceIdentity>
        );
      },
    },
    {
      id: "locales",
      label: intl.formatMessage(messages.localesColumn),
      width: "compact",
      overflow: "wrap",
      cell: (document) => (
        <LanguageList
          locales={guidelineDocumentLocales(document)}
          empty={<FormattedMessage {...messages.allLocales} />}
        />
      ),
    },
    {
      id: "projects",
      label: intl.formatMessage(messages.projectsColumn),
      width: "compact",
      overflow: "wrap",
      cell: (document) => (
        <GuidelineLinkedProjects
          organizationSlug={organizationSlug}
          linkedProjects={linkedProjectsFor(document)}
        />
      ),
    },
    {
      id: "status",
      label: intl.formatMessage(messages.statusColumn),
      width: "narrow",
      cell: (document) => (
        <GuidelineStatusBadge status={guidelineDocumentDisplayStatus(document)} />
      ),
    },
  ];
  if (canUpdate || canAssignGuideline) {
    columns.push({
      id: "actions",
      label: intl.formatMessage(messages.actionsColumn),
      width: "medium",
      align: "end",
      overflow: "wrap",
      cell: (document) => {
        const isUnassigned = unassignedId === document.id;
        if (removed.markAt(document.id)) {
          return isUnassigned ? (
            <Row spacing="0.5u" alignX="end">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                // It takes the place of the button that was just pressed.
                autoFocus
                pending={assignAgain.isPending}
                aria-label={intl.formatMessage(messages.undoUnassign, { title: document.title })}
                onClick={() => assignAgain.mutate(document.id)}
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
        const showProjectUnassign = Boolean(
          canAssignGuideline &&
          projectId &&
          assignedIdsByDocument.get(document.id)?.includes(projectId) &&
          !document.isGlobal &&
          document.projectId == null,
        );
        return canUpdate || showProjectUnassign ? (
          <GuidelineDocumentActions
            client={client}
            organizationSlug={organizationSlug}
            projectId={projectId}
            document={document}
            linkedProjects={linkedProjectsFor(document)}
            showProjectUnassign={showProjectUnassign}
            alwaysApplyMark={done.markAt(`${document.id}:always-apply`)}
            onEdit={setEditingDocument}
            onAlwaysApplySaved={() =>
              done.show(intl.formatMessage(doneMarkMessages.saved), `${document.id}:always-apply`)
            }
            onUnassigned={() => {
              setUnassignedId(document.id);
              removed.remove(document, intl.formatMessage(doneMarkMessages.removed), {
                canUndo: true,
              });
            }}
            onDeleted={() => {
              setUnassignedId(null);
              removed.remove(document, intl.formatMessage(doneMarkMessages.deleted));
            }}
            onStart={failure.clear}
            onFailure={(title, error) => {
              setFailedDocumentId(document.id);
              failure.show(title, goSvcErrorMessage(error, ""));
            }}
          />
        ) : null;
      },
    });
  }

  return (
    <Rows tagName="section" spacing="3u">
      <WorkspaceListHeader
        title={title}
        views={[
          { value: "all", label: intl.formatMessage(workspaceListViewMessages.all) },
          { value: "ready", label: intl.formatMessage(messages.ready) },
          { value: "processing", label: intl.formatMessage(messages.processing) },
          { value: "failed", label: intl.formatMessage(messages.failed) },
        ]}
        selectedView={listView}
        onViewChange={setListView}
        search={
          showFirstRun
            ? undefined
            : {
                value: search,
                onChange: setSearch,
                placeholder: intl.formatMessage(messages.searchPlaceholder),
              }
        }
        actions={
          createGuidelineHref ? (
            <Button size="sm" render={<Link href={createGuidelineHref} />}>
              <PlusIcon data-icon="inline-start" />
              <FormattedMessage {...knowledgePageViewMessages.addSources} />
            </Button>
          ) : undefined
        }
      />
      {showFirstRun ? (
        <GuidelinesEmptyState uploadHref={showFirstRun} />
      ) : (
        <GroupedTable
          ariaLabel={title}
          columns={columns}
          getRowId={(document) => document.id}
          isNewRow={(document) =>
            done.labelAt(document.id) === intl.formatMessage(doneMarkMessages.added)
          }
          rowFailure={(document) => (document.id === failedDocumentId ? failure.notice : null)}
          showGroupHeaders={false}
          groups={[
            {
              id: "guidelines",
              title,
              count: visibleDocuments.length,
              items: isSuccess ? removed.rows : [],
              query: {
                isLoading,
                isError,
                isSuccess,
                error:
                  query.error ??
                  (projectListFailed ? (assignmentsQuery.error ?? orgDocumentsQuery.error) : null),
                refetch: () => {
                  void query.refetch();
                  if (projectId) {
                    void assignmentsQuery.refetch();
                    void orgDocumentsQuery.refetch();
                  }
                },
              },
              emptyTitle: intl.formatMessage(
                showAssignEmpty
                  ? messages.emptyProjectAssignableTitle
                  : projectScoped
                    ? messages.emptyProjectTitle
                    : messages.emptyTitle,
              ),
              emptyDescription: intl.formatMessage(
                showAssignEmpty
                  ? messages.emptyProjectAssignableDescription
                  : projectScoped
                    ? messages.emptyProjectDescription
                    : messages.emptyDescription,
              ),
              isFiltered: Boolean(searchText),
              noResults: { title: intl.formatMessage(messages.noResults) },
              emptyAction:
                showAssignEmpty && projectId ? (
                  <ProjectGuidelineAssign
                    organizationSlug={organizationSlug}
                    projectId={projectId}
                    enabled
                    placement="inline"
                    onAssigned={showAssigned}
                  />
                ) : null,
            },
          ]}
        />
      )}
      {canUpdate ? (
        <GuidelineTextDocumentDialog
          open={editingDocument != null}
          onOpenChange={(open) => {
            if (!open) setEditingDocument(null);
          }}
          organizationSlug={organizationSlug}
          projectId={projectId}
          document={editingDocument}
          onSaved={(documentId) => {
            if (documentId) done.show(intl.formatMessage(doneMarkMessages.saved), documentId);
          }}
        />
      ) : null}
      {projectId && isSuccess && (visibleDocuments.length > 0 || removed.hasRemoved) ? (
        <ProjectGuidelineAssign
          organizationSlug={organizationSlug}
          projectId={projectId}
          enabled={canAssignGuideline ?? false}
          placement="footer"
          onAssigned={showAssigned}
        />
      ) : null}
    </Rows>
  );
}
