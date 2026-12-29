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
import { useEffect, useEffectEvent, useId, useState, type ReactNode } from "react";
import {
  CaretDownIcon,
  CaretUpIcon,
  DotsSixVerticalIcon,
  InfoIcon,
  PlusIcon,
} from "@phosphor-icons/react";
import { observer } from "mobx-react-lite";
import { Reorder, useDragControls } from "motion/react";
import { FormattedMessage, useIntl, type IntlShape } from "react-intl";

import { LoadingRows } from "@/components/ui/loading-shapes";
import { MemoryPenaltySelect } from "@/packages/projects/using-translation-memories/memory-penalty-select";
import { MemoryRoleSelect } from "@/packages/projects/using-translation-memories/memory-role-select";
import { memoryRoleSelectMessages } from "@/packages/projects/using-translation-memories/memory-role-select.messages";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ProjectsIcon } from "@/components/ui/app-icons";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { FormDialog } from "@/components/ui/form-dialog";
import { LanguageList } from "@/components/ui/language";
import { Field, FieldLabel } from "@/components/ui/field";
import { Box } from "@/components/ui/layout/box";
import { Column } from "@/components/ui/layout/column";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { List, ListItem } from "@/components/ui/list";
import { LoadError } from "@/components/ui/load-error";
import { LockedNote } from "@/components/ui/locked";
import { SearchField } from "@/components/ui/search-field";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Text, Title } from "@/components/ui/typography";
import { useAction } from "@/hooks/use-action";
import { cn } from "@/lib/primitives/cn";

import {
  MemoryProjectsDialogStore,
  type MemoryProjectDraft,
} from "./store/memory-projects-dialog-store";
import type {
  AssignableMemoryProject,
  MemoryInOrder,
  MemoryProject,
  MemoryProjectChanges,
} from "./memory-project";
import { memoryProjectsDialogMessages as messages } from "./memory-projects-dialog.messages";

/** Projects offered before the person has to search. */
const SHOWN_ASSIGNABLE_PROJECTS = 5;
const SEARCH_DELAY_MS = 250;

/** How a save went. Someone else can have changed the projects since the dialog loaded them. */
export type MemoryProjectsSaveResult =
  | { status: "saved" }
  /** With the projects as they are now, when they could be loaded. */
  | { status: "stale"; projects?: readonly MemoryProject[] };

type ProjectLinkProps = { projectId: string; className: string; children: ReactNode };

type DialogProps = {
  memory: { id: string; name: string; status: string; source: string };
  /** Everyone who can open the memory sees its projects; only its editors change them. */
  canEdit: boolean;
  /** The projects that use it. Later changes don't reach a dialog that is open. */
  projects: readonly MemoryProject[] | undefined;
  /** Why the projects did not load. */
  loadError: string | null;
  isLoading: boolean;
  onRetryLoad: () => void;
  /** Projects that could use it too, for the last text given to `onSearch`. */
  assignable: AssignableMemoryProjects;
  /** Called once the person pauses typing, and with nothing when the search first shows. */
  onSearch: (search: string) => void;
  /** Rejects when it can't be saved, with the reason. */
  onSave: (changes: MemoryProjectChanges) => Promise<MemoryProjectsSaveResult>;
  renderProjectLink: (props: ProjectLinkProps) => ReactNode;
};

type AssignableMemoryProjects = {
  projects: readonly AssignableMemoryProject[];
  /** How many match. `projects` can hold only the first ones. */
  total: number;
  isLoading: boolean;
  isLoaded: boolean;
  /** Why the search failed. */
  error: string | null;
  onRetry: () => void;
};

/**
 * Which projects use a memory, how each one uses it, and its place among the project's memories.
 * Changes are kept in the dialog until Save writes them all together.
 */
export const MemoryProjectsDialog = observer(function MemoryProjectsDialog({
  open,
  onOpenChange,
  memory,
  canEdit,
  projects,
  loadError,
  isLoading,
  onRetryLoad,
  assignable,
  onSearch,
  onSave,
  renderProjectLink,
}: DialogProps & { open: boolean; onOpenChange: (open: boolean) => void }) {
  const intl = useIntl();
  const headingId = useId();
  const failure = useFailureNotice();
  const [store, setStore] = useState<MemoryProjectsDialogStore | null>(null);
  const [isStale, setIsStale] = useState(false);
  const [wasOpen, setWasOpen] = useState(open);
  const storeFrom = (current: readonly MemoryProject[]) =>
    new MemoryProjectsDialogStore({ memoryId: memory.id, name: memory.name }, current);

  // Made once per opening, so a refetch behind the dialog does not drop unsaved changes.
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setStore(null);
      setIsStale(false);
      failure.clear();
    }
  } else if (open && !store && projects) {
    setStore(storeFrom(projects));
  }

  const save = useAction({
    onStart: () => {
      failure.clear();
      setIsStale(false);
    },
    run: onSave,
    onDone: (result) => {
      if (result.status === "saved") {
        onOpenChange(false);
        return;
      }
      if (result.projects) setStore(storeFrom(result.projects));
      setIsStale(true);
    },
    onFail: (_, error) => failure.show(intl.formatMessage(messages.saveFailed), error),
  });

  return (
    <FormDialog
      size="2xl"
      open={open}
      onOpenChange={(next) => {
        if (next || !save.isPending) onOpenChange(next);
      }}
      title={<FormattedMessage {...messages.title} values={{ memoryName: memory.name }} />}
      description={<FormattedMessage {...messages.description} />}
      top={
        canEdit && store ? (
          <ProjectSearch store={store} assignable={assignable} onSearch={onSearch} />
        ) : canEdit ? null : (
          <LockedNote kind="viewOnly">
            <FormattedMessage {...messages.viewOnly} />
          </LockedNote>
        )
      }
      warning={isStale ? <FormattedMessage {...messages.stale} /> : null}
      failure={failure.notice}
      closeOnly={canEdit ? undefined : <FormattedMessage {...messages.close} />}
      submitLabel={<FormattedMessage {...messages.save} />}
      submitDisabled={!store?.isDirty}
      pending={save.isPending}
      onSubmit={() => {
        if (store) save.start(store.changes);
      }}
    >
      {store ? (
        <>
          <Box tagName="section" display="grid" spacing="1u" aria-labelledby={headingId}>
            <Title tagName="h3" id={headingId} typographyRole="group-title">
              <FormattedMessage {...messages.assigned} values={{ count: store.projects.length }} />
            </Title>
            {store.projects.length > 0 ? (
              <List variant="divided" density="compact" frame="outline">
                {store.projects.map((project) => (
                  <ProjectRow
                    key={project.projectId}
                    memory={memory}
                    renderProjectLink={renderProjectLink}
                    canEdit={canEdit}
                    disabled={save.isPending}
                    store={store}
                    project={project}
                  />
                ))}
              </List>
            ) : (
              <Text size="small" tone="subtle">
                <FormattedMessage {...messages.empty} />
              </Text>
            )}
          </Box>
          <Alert intent="info" appearance="muted" size="compact" announce="static">
            <InfoIcon />
            <AlertTitle>
              <FormattedMessage {...messages.priorityTitle} />
            </AlertTitle>
            <AlertDescription>
              <FormattedMessage {...messages.priorityDescription} />{" "}
              <FormattedMessage {...messages.accessDescription} />
            </AlertDescription>
          </Alert>
        </>
      ) : loadError !== null ? (
        <LoadError
          size="compact"
          title={loadError || intl.formatMessage(messages.loadFailed)}
          onRetry={onRetryLoad}
          retrying={isLoading}
        />
      ) : (
        <LoadingRows rows={5} density="compact" icon flush />
      )}
    </FormDialog>
  );
});

function useDelayed(value: string, delayMs: number) {
  const [delayed, setDelayed] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDelayed(value), delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);
  return delayed;
}

const ProjectSearch = observer(function ProjectSearch({
  store,
  assignable,
  onSearch,
}: {
  store: MemoryProjectsDialogStore;
  assignable: AssignableMemoryProjects;
  onSearch: (search: string) => void;
}) {
  const intl = useIntl();
  const searchId = useId();
  const search = useDelayed(store.search.trim(), SEARCH_DELAY_MS);
  const startSearch = useEffectEvent(onSearch);
  useEffect(() => startSearch(search), [search]);
  const matches = store.assignable(assignable.projects);
  const shown = matches.slice(0, SHOWN_ASSIGNABLE_PROJECTS);
  // The server counts every match but sends only the first ones.
  const more = matches.length - shown.length + (assignable.total - assignable.projects.length);

  return (
    <Box display="grid" spacing="1u">
      <Field density="compact">
        <FieldLabel htmlFor={searchId}>
          <FormattedMessage {...messages.search} />
        </FieldLabel>
        <SearchField
          id={searchId}
          value={store.search}
          pending={assignable.isLoading}
          onValueChange={(value) => store.setSearch(value)}
        />
      </Field>
      {assignable.error !== null ? (
        <LoadError
          size="compact"
          title={assignable.error || intl.formatMessage(messages.searchFailed)}
          onRetry={assignable.onRetry}
          retrying={assignable.isLoading}
        />
      ) : null}
      {shown.length > 0 ? (
        <List spacing="0.25u">
          {shown.map((project) => (
            <ListItem key={project.projectId}>
              <Row spacing="1u" alignY="center" width="auto">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  aria-label={intl.formatMessage(messages.add, { name: project.projectName })}
                  aria-describedby={`${searchId}-${project.projectId}`}
                  onClick={() => store.add(project)}
                >
                  <PlusIcon data-icon="inline-start" />
                  <ProjectsIcon aria-hidden />
                  <Text tagName="span" lineClamp={1} size="inherit">
                    {project.projectName}
                  </Text>
                </Button>
                <Row
                  id={`${searchId}-${project.projectId}`}
                  spacing="1u"
                  spacingY="0"
                  alignY="center"
                  wrap="wrap"
                  constrainChildren={false}
                  textSize="xsmall"
                  textTone="subtle"
                >
                  <LanguageList
                    locales={project.targetLocales}
                    show="code"
                    limit={3}
                    empty={<FormattedMessage {...messages.noLanguages} />}
                  />
                  <FormattedMessage
                    {...messages.otherMemories}
                    values={{ count: project.memories.length }}
                  />
                </Row>
              </Row>
            </ListItem>
          ))}
        </List>
      ) : assignable.isLoaded ? (
        <Text size="small" tone="subtle">
          <FormattedMessage
            {...(store.search.trim() ? messages.noResults : messages.noAvailable)}
          />
        </Text>
      ) : null}
      {more > 0 ? (
        <Text size="small" tone="subtle">
          <FormattedMessage {...messages.moreResults} values={{ count: more }} />
        </Text>
      ) : null}
    </Box>
  );
});

/** A memory's place among a project's memories, such as "Priority 2 of 3". */
function priorityLabel(order: readonly MemoryInOrder[], memoryId: string, intl: IntlShape) {
  if (order.length <= 1) return intl.formatMessage(messages.onlyMemory);
  return intl.formatMessage(messages.priority, {
    rank: order.findIndex((memory) => memory.memoryId === memoryId) + 1,
    total: order.length,
  });
}

const ProjectRow = observer(function ProjectRow({
  memory,
  renderProjectLink,
  canEdit,
  disabled,
  store,
  project,
}: {
  memory: DialogProps["memory"];
  renderProjectLink: DialogProps["renderProjectLink"];
  canEdit: boolean;
  disabled: boolean;
  store: MemoryProjectsDialogStore;
  project: MemoryProjectDraft;
}) {
  const intl = useIntl();
  const { projectId, projectName, order } = project;
  const hasOrder = order.length > 1;
  const expanded = hasOrder && store.expandedProjectId === projectId;

  return (
    <ListItem>
      <Rows spacing="1u">
        <Row spacing="1.5u" alignY="start" width="auto">
          <ProjectsIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-subtle-foreground" />
          <Column alignY="start">
            {renderProjectLink({
              projectId,
              className: "text-sm font-medium break-words text-foreground hover:underline",
              children: projectName,
            })}
            <Text size="small" wrapStyle="pretty" tone="subtle">
              <LanguageList
                locales={project.targetLocales}
                limit={6}
                empty={<FormattedMessage {...messages.noLanguages} />}
              />
            </Text>
          </Column>
          {store.isNew(projectId) ? (
            <Badge variant="secondary">
              <FormattedMessage {...messages.newProject} />
            </Badge>
          ) : null}
          {canEdit ? (
            <Button
              type="button"
              variant="quiet"
              size="xs"
              disabled={disabled}
              aria-label={intl.formatMessage(messages.removeLabel, { name: projectName })}
              onClick={() => store.remove(projectId)}
            >
              <FormattedMessage {...messages.remove} />
            </Button>
          ) : null}
        </Row>
        <Row
          spacing="1.5u"
          alignX="spaceBetween"
          alignY="center"
          wrap="wrap"
          constrainChildren={false}
          width="auto"
        >
          {hasOrder ? (
            <Button
              type="button"
              variant="quiet"
              size="xs"
              aria-expanded={expanded}
              aria-label={`${priorityLabel(order, memory.id, intl)}. ${intl.formatMessage(messages.showOrder, { name: projectName })}`}
              onClick={() => store.toggleExpanded(projectId)}
            >
              {priorityLabel(order, memory.id, intl)}
              <CaretDownIcon
                data-icon="inline-end"
                className={cn("transition-transform", expanded && "rotate-180")}
              />
            </Button>
          ) : (
            <Text tagName="span" size="xsmall" tone="subtle">
              {priorityLabel(order, memory.id, intl)}
            </Text>
          )}
          <Row spacing="1.5u" alignY="center" wrap="wrap" constrainChildren={false} width="auto">
            {canEdit ? (
              <>
                {/* Penalties work on the memories we store, not on a connected TMS's. */}
                {memory.source === "native" ? (
                  <MemoryPenaltySelect
                    id={`memory-project-penalty-${projectId}`}
                    penalty={project.matchPenalty}
                    disabled={disabled}
                    onPenaltyChange={(penalty) => store.setMatchPenalty(projectId, penalty)}
                  />
                ) : null}
                <MemoryRoleSelect
                  id={`memory-project-role-${projectId}`}
                  role={project.role}
                  autoPromote={project.autoPromote}
                  disabled={disabled}
                  masterDisabled={memory.source !== "native" || memory.status !== "active"}
                  onRoleChange={(role) => store.setRole(projectId, role)}
                  onAutoPromoteChange={(autoPromote) =>
                    store.setAutoPromote(projectId, autoPromote)
                  }
                />
              </>
            ) : (
              <Badge variant="outline">
                <FormattedMessage {...memoryRoleSelectMessages[project.role]} />
              </Badge>
            )}
          </Row>
        </Row>
        {expanded ? (
          <Rows spacing="0.5u">
            <Text size="small" wrapStyle="pretty" tone="subtle">
              <FormattedMessage {...(canEdit ? messages.orderHelp : messages.orderHelpReadOnly)} />
            </Text>
            <Reorder.Group
              as="ol"
              axis="y"
              values={order}
              onReorder={(next: MemoryInOrder[]) => store.setOrder(projectId, next)}
              className="grid gap-1.5"
            >
              {order.map((item, index) => (
                <MemoryOrderItem
                  key={item.memoryId}
                  memory={item}
                  rank={index + 1}
                  total={order.length}
                  isCurrent={item.memoryId === memory.id}
                  canMove={canEdit && !disabled}
                  onMove={(offset) => store.move(projectId, item.memoryId, offset)}
                />
              ))}
            </Reorder.Group>
          </Rows>
        ) : null}
      </Rows>
    </ListItem>
  );
});

function MemoryOrderItem({
  memory,
  rank,
  total,
  isCurrent,
  canMove,
  onMove,
}: {
  memory: MemoryInOrder;
  rank: number;
  total: number;
  isCurrent: boolean;
  canMove: boolean;
  onMove: (offset: -1 | 1) => void;
}) {
  const intl = useIntl();
  const controls = useDragControls();
  const { name } = memory;

  return (
    <Reorder.Item
      as="li"
      value={memory}
      dragListener={false}
      dragControls={controls}
      className={cn(
        "flex items-center gap-2 rounded-lg border border-border bg-background px-2 py-1.5 text-sm",
        isCurrent && "border-primary-border bg-primary-muted",
      )}
    >
      {canMove ? (
        <Tooltip>
          <TooltipTrigger
            render={
              // oxlint-disable-next-line hyperlocalise/no-raw-html -- the drag handle sets its own cursor and touch action
              <span
                aria-hidden
                className="flex cursor-grab touch-none text-muted-foreground active:cursor-grabbing"
                onPointerDown={(event) => controls.start(event)}
              />
            }
          >
            <DotsSixVerticalIcon className="size-3.5" />
          </TooltipTrigger>
          <TooltipContent>{intl.formatMessage(messages.drag, { name })}</TooltipContent>
        </Tooltip>
      ) : null}
      <Column
        tagName="span"
        width="1rem"
        alignY="center"
        textAlign="center"
        textNumeric="tabular"
        textSize="xsmall"
        textTone="subtle"
      >
        {intl.formatNumber(rank)}
      </Column>
      <Text tagName="span" minWidth="0" flexSize="grow" lineClamp={1} size="inherit">
        {name}
      </Text>
      {isCurrent ? (
        <Text tagName="span" flexSize="fixed" size="xsmall" tone="info">
          <FormattedMessage {...messages.thisMemory} />
        </Text>
      ) : null}
      {canMove ? (
        <>
          <Button
            type="button"
            variant="quiet"
            size="icon-xs"
            disabled={rank === 1}
            aria-label={intl.formatMessage(messages.moveUp, { name })}
            onClick={() => onMove(-1)}
          >
            <CaretUpIcon />
          </Button>
          <Button
            type="button"
            variant="quiet"
            size="icon-xs"
            disabled={rank === total}
            aria-label={intl.formatMessage(messages.moveDown, { name })}
            onClick={() => onMove(1)}
          >
            <CaretDownIcon />
          </Button>
        </>
      ) : null}
    </Reorder.Item>
  );
}
