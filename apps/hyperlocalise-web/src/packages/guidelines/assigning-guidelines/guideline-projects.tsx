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
import { useState, type ReactNode } from "react";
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
import { useAction } from "@/hooks/use-action";
import { useRemovedRow } from "@/hooks/use-removed-row";

import { guidelineProjectsMessages as messages } from "./guideline-projects.messages";

export type GuidelineProject = { id: string; name: string };

const projectKey = (project: GuidelineProject) => project.id;

function ScopeBadge({ isGlobal, count }: { isGlobal: boolean; count: number }) {
  if (isGlobal) {
    return (
      <Badge variant="outline">
        <FormattedMessage {...messages.allProjects} />
      </Badge>
    );
  }
  if (count === 0) {
    return (
      <Badge variant="outline">
        <FormattedMessage {...messages.noProjects} />
      </Badge>
    );
  }
  return (
    <Badge variant="secondary">
      <FormattedMessage {...messages.selectedProjects} values={{ count }} />
    </Badge>
  );
}

function ProjectPicker({
  projects,
  onAssign,
  pending,
}: {
  projects: GuidelineProject[];
  onAssign: (projectId: string) => void;
  pending: boolean;
}) {
  const intl = useIntl();
  const [selected, setSelected] = useState<string>("");
  const selectedName = selected
    ? (projects.find((project) => project.id === selected)?.name ?? selected)
    : null;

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
          {projects.map((project) => (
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

/** Which projects use a guideline: all of them, or the ones that people choose here. */
export function GuidelineProjects({
  isGlobal,
  assigned,
  available,
  loading,
  loadFailed,
  onRetry,
  canUpdate,
  renderProjectLink,
  onScopeChange,
  onAssign,
  onUnassign,
}: {
  isGlobal: boolean;
  assigned: GuidelineProject[];
  /** The other projects. */
  available: GuidelineProject[];
  loading: boolean;
  loadFailed: boolean;
  onRetry: () => void;
  canUpdate: boolean;
  renderProjectLink: (project: GuidelineProject, className: string) => ReactNode;
  /** Over once the page shows what was saved, like `onAssign`. */
  onScopeChange: (isGlobal: boolean) => Promise<void>;
  onAssign: (projectId: string) => Promise<void>;
  /** Over once it is saved, so the row can say so before it is gone from `assigned`. */
  onUnassign: (projectId: string) => Promise<void>;
}) {
  const intl = useIntl();
  const done = useDoneMark();
  const unassigned = useRemovedRow(assigned, projectKey);

  // Under the control that failed: the box for all projects, the picker, or the row of a project.
  const failure = useFailureNotice();
  const [failedAt, setFailedAt] = useState<{ projectId: string } | "scope" | "picker">("scope");
  const noticeAt = (projectId: string) =>
    typeof failedAt === "object" && failedAt.projectId === projectId ? failure.notice : null;

  const assign = useAction({
    onStart: failure.clear,
    run: onAssign,
    onDone: (_result, projectId) => {
      const isUndo = unassigned.markAt(projectId) !== null;
      if (isUndo) unassigned.clear();
      done.show(
        intl.formatMessage(isUndo ? doneMarkMessages.restored : doneMarkMessages.added),
        projectId,
      );
    },
    onFail: (projectId, error) => {
      setFailedAt(unassigned.markAt(projectId) ? { projectId } : "picker");
      failure.show(intl.formatMessage(messages.assignFailed), error);
    },
  });
  const unassign = useAction({
    onStart: failure.clear,
    run: onUnassign,
    onDone: (_result, projectId) => {
      const project = assigned.find((item) => item.id === projectId);
      if (project) {
        unassigned.remove(project, intl.formatMessage(doneMarkMessages.removed), {
          canUndo: true,
        });
      }
    },
    onFail: (projectId, error) => {
      setFailedAt({ projectId });
      failure.show(intl.formatMessage(messages.removeFailed), error);
    },
  });
  const changeScope = useAction({
    onStart: failure.clear,
    run: onScopeChange,
    onDone: () => done.show(intl.formatMessage(doneMarkMessages.saved), "scope"),
    onFail: (_isGlobal, error) => {
      setFailedAt("scope");
      failure.show(intl.formatMessage(messages.scopeFailed), error);
    },
  });

  if (loading) {
    return <Skeleton height={32} width="full" />;
  }
  if (loadFailed) {
    return (
      <LoadError
        size="compact"
        title={<FormattedMessage {...messages.loadFailed} />}
        onRetry={onRetry}
      />
    );
  }

  return (
    <Rows tagName="section" data-testid="guideline-document-assignments" spacing="1.5u">
      <Row spacing="1u" alignX="spaceBetween" alignY="center" wrap="wrap" constrainChildren={false}>
        <Title tagName="h2" typographyRole="card-title" tone="content">
          <FormattedMessage {...messages.sectionTitle} />
        </Title>
        <ScopeBadge isGlobal={isGlobal} count={assigned.length} />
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
              disabled={changeScope.isPending}
              onChange={(event) => changeScope.start(event.target.checked)}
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
            const removedMark = unassigned.markAt(project.id);
            return (
              <Rows key={project.id} spacing="0.5u">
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
                    {renderProjectLink(
                      project,
                      "text-sm font-medium text-foreground underline underline-offset-2",
                    )}
                    {removedMark ?? done.markAt(project.id)}
                  </Row>
                  {canUpdate && removedMark ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      // It takes the place of the button that was just pressed.
                      autoFocus
                      pending={assign.isPending}
                      onClick={() => assign.start(project.id)}
                      aria-label={intl.formatMessage(messages.undoRemove, {
                        name: project.name,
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
                      onClick={() => unassign.start(project.id)}
                      aria-label={intl.formatMessage(messages.remove)}
                    >
                      <FormattedMessage {...messages.remove} />
                    </Button>
                  ) : null}
                </Box>
                {noticeAt(project.id)}
              </Rows>
            );
          })}
        </Box>
        {canUpdate && !isGlobal ? (
          <Rows spacing="1u">
            <ProjectPicker
              projects={available}
              onAssign={assign.start}
              pending={assign.isPending}
            />
            {failedAt === "picker" ? failure.notice : null}
          </Rows>
        ) : null}
      </Box>
    </Rows>
  );
}
