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
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowCounterClockwiseIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { LoadError } from "@/components/ui/load-error";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Text, Title, TypographyP } from "@/components/ui/typography";
import { buildProjectPath } from "@/components/app-shell/navigation-config";
import { useRemovedRow } from "@/hooks/use-removed-row";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import type { GuidelineProjectAssignment } from "@/lib/go-svc/go-svc-guidelines-api";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";

import { guidelineDocumentAssignmentsMessages as messages } from "./guideline-document-assignments.messages";

export function guidelineDocumentAssignmentsQueryKey(organizationSlug: string) {
  return ["guideline-document-assignments", organizationSlug] as const;
}

export function guidelineAssignmentProjectsQueryKey(organizationSlug: string) {
  return ["guideline-assignment-projects", organizationSlug] as const;
}

const assignmentKey = (assignment: GuidelineProjectAssignment) => assignment.projectId;

function ScopeBadge({ isGlobal, projectIds }: { isGlobal: boolean; projectIds: string[] }) {
  if (isGlobal) {
    return (
      <Badge variant="outline">
        <FormattedMessage {...messages.allProjects} />
      </Badge>
    );
  }
  if (projectIds.length === 0) {
    return (
      <Badge variant="outline">
        <FormattedMessage {...messages.noProjects} />
      </Badge>
    );
  }
  return (
    <Badge variant="secondary">
      <FormattedMessage {...messages.selectedProjects} values={{ count: projectIds.length }} />
    </Badge>
  );
}

function ProjectPicker({
  organizationSlug,
  assignedIds,
  onAssign,
  pending,
}: {
  organizationSlug: string;
  assignedIds: Set<string>;
  onAssign: (projectId: string) => void;
  pending: boolean;
}) {
  const intl = useIntl();
  const { client } = useGoSvcClient();
  const [selected, setSelected] = useState<string>("");
  const projectsQuery = useQuery({
    queryKey: guidelineAssignmentProjectsQueryKey(organizationSlug),
    queryFn: ({ signal }) => client.project.list(organizationSlug, { signal }),
  });
  const projectNames = useMemo(
    () =>
      new Map((projectsQuery.data?.projects ?? []).map((project) => [project.id, project.name])),
    [projectsQuery.data],
  );
  const available = [...projectNames.entries()]
    .filter(([id]) => !assignedIds.has(id))
    .map(([id, name]) => ({ id, name }));
  const selectedName = selected ? (projectNames.get(selected) ?? selected) : null;

  return (
    <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false} width="auto">
      <Select value={selected} onValueChange={(value) => setSelected(value ?? "")}>
        <SelectTrigger aria-label={intl.formatMessage(messages.selectProject)} width="md">
          {selectedName ? (
            <Text tagName="span" lineClamp={1} size="inherit">
              {selectedName}
            </Text>
          ) : (
            <SelectValue placeholder={intl.formatMessage(messages.selectProject)} />
          )}
        </SelectTrigger>
        <SelectContent>
          {available.map((project) => (
            <SelectItem key={project.id} value={project.id} label={project.name}>
              {project.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Button
        type="button"
        size="sm"
        disabled={!selected || pending}
        onClick={() => {
          onAssign(selected);
          setSelected("");
        }}
      >
        <FormattedMessage {...messages.assign} />
      </Button>
    </Row>
  );
}

/**
 * Project assignment section for a single org-wide guideline document.
 * Project-owned documents are implicitly scoped and do not render this.
 */
export function GuidelineDocumentAssignments({
  organizationSlug,
  documentId,
  canUpdate,
}: {
  organizationSlug: string;
  documentId: string;
  canUpdate: boolean;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const { client, loading } = useGoSvcClient();

  const assignmentsQuery = useQuery({
    queryKey: guidelineDocumentAssignmentsQueryKey(organizationSlug),
    enabled: !loading,
    queryFn: ({ signal }) =>
      client.guidelines.listAllDocumentAssignments(organizationSlug, { signal }),
  });
  const projectsQuery = useQuery({
    queryKey: guidelineAssignmentProjectsQueryKey(organizationSlug),
    enabled: !loading,
    queryFn: ({ signal }) => client.project.list(organizationSlug, { signal }),
  });
  const assignmentIdsByDocument = useMemo(
    () =>
      new Map(
        (assignmentsQuery.data?.assignments ?? []).map(
          (entry) => [entry.documentId, entry.projectIds] as const,
        ),
      ),
    [assignmentsQuery.data],
  );
  const projectNames = useMemo(
    () =>
      new Map((projectsQuery.data?.projects ?? []).map((project) => [project.id, project.name])),
    [projectsQuery.data],
  );
  const documentQuery = useQuery({
    // Single-document fetch for scope display; shares the detail page's
    // ["guideline-document", org, undefined, id] cache entry.
    queryKey: ["guideline-document", organizationSlug, undefined, documentId],
    enabled: !loading,
    queryFn: async ({ signal }) =>
      client.guidelines.getDocument(organizationSlug, documentId, undefined, { signal }),
  });

  const invalidate = () =>
    queryClient.invalidateQueries({
      queryKey: guidelineDocumentAssignmentsQueryKey(organizationSlug),
    });

  const assigned = useMemo<GuidelineProjectAssignment[]>(
    () =>
      (assignmentIdsByDocument.get(documentId) ?? []).map((projectId) => ({
        projectId,
        projectName: projectNames.get(projectId) ?? projectId,
      })),
    [assignmentIdsByDocument, documentId, projectNames],
  );
  const done = useDoneMark();
  const unassigned = useRemovedRow(assigned, assignmentKey);

  // Under the control that failed: the box for all projects, the picker, or the row of a project.
  const failure = useFailureNotice();
  const [failedAt, setFailedAt] = useState<{ projectId: string } | "scope" | "picker">("scope");
  const noticeAt = (projectId: string) =>
    typeof failedAt === "object" && failedAt.projectId === projectId ? failure.notice : null;

  const attachDocument = useMutation({
    onMutate: failure.clear,
    mutationFn: (projectId: string) =>
      client.guidelines.attachDocumentProject(organizationSlug, documentId, projectId),
    onSuccess: async (_data, projectId) => {
      await invalidate();
      const isUndo = unassigned.markAt(projectId) !== null;
      if (isUndo) unassigned.clear();
      done.show(
        intl.formatMessage(isUndo ? doneMarkMessages.restored : doneMarkMessages.added),
        projectId,
      );
    },
    onError: (error, projectId) => {
      setFailedAt(unassigned.markAt(projectId) ? { projectId } : "picker");
      failure.show(intl.formatMessage(messages.assignFailed), goSvcErrorMessage(error, ""));
    },
  });
  const detachDocument = useMutation({
    onMutate: failure.clear,
    mutationFn: (projectId: string) =>
      client.guidelines.detachDocumentProject(organizationSlug, documentId, projectId),
    onSuccess: async (_data, projectId) => {
      const project = assigned.find((item) => item.projectId === projectId);
      if (project) {
        unassigned.remove(project, intl.formatMessage(doneMarkMessages.removed), {
          canUndo: true,
        });
      }
      await invalidate();
    },
    onError: (error, projectId) => {
      setFailedAt({ projectId });
      failure.show(intl.formatMessage(messages.removeFailed), goSvcErrorMessage(error, ""));
    },
  });
  const setGlobal = useMutation({
    onMutate: failure.clear,
    mutationFn: (isGlobal: boolean) =>
      client.guidelines.updateDocument(organizationSlug, documentId, { isGlobal }),
    onSuccess: async () => {
      await Promise.all([
        invalidate(),
        queryClient.invalidateQueries({
          queryKey: ["guideline-document", organizationSlug, undefined, documentId],
        }),
        queryClient.invalidateQueries({ queryKey: ["guideline-documents", organizationSlug] }),
      ]);
      done.show(intl.formatMessage(doneMarkMessages.saved), "scope");
    },
    onError: (error) => {
      setFailedAt("scope");
      failure.show(intl.formatMessage(messages.scopeFailed), goSvcErrorMessage(error, ""));
    },
  });

  if (loading || assignmentsQuery.isPending) {
    return <Skeleton height={32} width="full" />;
  }
  if (assignmentsQuery.isError) {
    return (
      <LoadError
        size="compact"
        title={<FormattedMessage {...messages.loadFailed} />}
        onRetry={() => void assignmentsQuery.refetch()}
      />
    );
  }

  const projectIds = assigned.map((project) => project.projectId);
  const assignedIds = new Set(projectIds);
  const isGlobal = documentQuery.data?.isGlobal ?? false;

  return (
    <Rows tagName="section" data-testid="guideline-document-assignments" spacing="1.5u">
      <Row spacing="1u" alignX="spaceBetween" alignY="center" wrap="wrap" constrainChildren={false}>
        <Title tagName="h2" typographyRole="card-title" tone="content">
          <FormattedMessage {...messages.sectionTitle} />
        </Title>
        <ScopeBadge isGlobal={isGlobal} projectIds={projectIds} />
      </Row>
      <TypographyP maxWidth="42rem" size="small" tone="subtle" lineHeight="loose">
        <FormattedMessage {...messages.sectionDescription} />
      </TypographyP>
      {canUpdate ? (
        <Row spacing="1.5u" alignY="center" constrainChildren={false}>
          <label className="flex items-center gap-2 text-sm text-foreground">
            <input
              type="checkbox"
              checked={isGlobal}
              disabled={setGlobal.isPending}
              onChange={(event) => setGlobal.mutate(event.target.checked)}
              className="h-4 w-4 accent-primary"
            />
            <FormattedMessage {...messages.allProjects} />
          </label>
          {done.markAt("scope")}
        </Row>
      ) : null}
      {failedAt === "scope" ? failure.notice : null}
      <Box
        display="flex"
        flexDirection="column"
        spacing="1.5u"
        borderRadius="panel"
        border="standard"
        paddingX="2u"
        paddingY="1.5u"
      >
        <Box display="grid" spacing="1u">
          {unassigned.rows.map((project) => {
            const removedMark = unassigned.markAt(project.projectId);
            return (
              <Rows key={project.projectId} spacing="0.5u">
                <Box
                  display="flex"
                  alignY="center"
                  alignX="spaceBetween"
                  spacing="1u"
                  borderRadius="medium"
                  border="standard"
                  paddingX="1.5u"
                  paddingY="1u"
                >
                  <Row
                    spacing="1u"
                    alignY="center"
                    wrap="wrap"
                    constrainChildren={false}
                    width="auto"
                  >
                    <Link
                      href={buildProjectPath(organizationSlug, project.projectId)}
                      className="text-sm font-medium text-foreground underline underline-offset-2"
                    >
                      {project.projectName}
                    </Link>
                    {removedMark ?? done.markAt(project.projectId)}
                  </Row>
                  {canUpdate && removedMark ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      // It takes the place of the button that was just pressed.
                      autoFocus
                      pending={attachDocument.isPending}
                      onClick={() => attachDocument.mutate(project.projectId)}
                      aria-label={intl.formatMessage(messages.undoRemove, {
                        name: project.projectName,
                      })}
                    >
                      <ArrowCounterClockwiseIcon />
                      <FormattedMessage {...doneMarkMessages.undo} />
                    </Button>
                  ) : canUpdate ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => detachDocument.mutate(project.projectId)}
                      aria-label={intl.formatMessage(messages.remove)}
                    >
                      <FormattedMessage {...messages.remove} />
                    </Button>
                  ) : null}
                </Box>
                {noticeAt(project.projectId)}
              </Rows>
            );
          })}
        </Box>
        {canUpdate && !isGlobal ? (
          <Rows spacing="1u">
            <ProjectPicker
              organizationSlug={organizationSlug}
              assignedIds={assignedIds}
              onAssign={(projectId) => attachDocument.mutate(projectId)}
              pending={attachDocument.isPending}
            />
            {failedAt === "picker" ? failure.notice : null}
          </Rows>
        ) : null}
      </Box>
    </Rows>
  );
}
