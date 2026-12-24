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
import { useEffect, useId, useState } from "react";
import {
  CaretDownIcon,
  CaretUpIcon,
  DotsSixVerticalIcon,
  InfoIcon,
  PlusIcon,
} from "@phosphor-icons/react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { observer } from "mobx-react-lite";
import { Reorder, useDragControls } from "motion/react";
import { FormattedMessage, useIntl, type IntlShape } from "react-intl";
import { toast } from "sonner";

import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { MemoryPenaltySelect } from "@/components/translation-memory/memory-penalty-select";
import { MemoryRoleSelect } from "@/components/translation-memory/memory-role-select";
import { memoryRoleSelectMessages } from "@/components/translation-memory/memory-role-select.messages";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldLabel } from "@/components/ui/field";
import { Box } from "@/components/ui/layout/box";
import { Column } from "@/components/ui/layout/column";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { List, ListItem } from "@/components/ui/list";
import { LoadError } from "@/components/ui/load-error";
import { ScrollArea } from "@/components/ui/scroll-area";
import { SearchField } from "@/components/ui/search-field";
import { Spinner } from "@/components/ui/spinner";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Text, Title } from "@/components/ui/typography";
import type { MemoryProject } from "@/lib/go-svc/go-svc-client.types";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-request";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { formatLocaleDisplayName } from "@/lib/i18n/locale-display-names.messages";
import { cn } from "@/lib/primitives/cn";

import {
  TmProjectsDialogStore,
  type MemoryInOrder,
  type MemoryProjectDraft,
} from "../store/tm-projects-dialog-store";
import { tmProjectsDialogMessages as messages } from "./tm-projects-dialog.messages";

/** Projects offered before the person has to search. */
const SHOWN_ASSIGNABLE_PROJECTS = 5;
const SEARCH_DELAY_MS = 250;

export function tmProjectsQueryKey(organizationSlug: string, memoryId: string) {
  return ["translation-memory-projects", organizationSlug, memoryId];
}

type DialogProps = {
  organizationSlug: string;
  memory: { id: string; name: string; status: string; source: string };
  /** Everyone who can open the memory sees its projects; only its editors change them. */
  canEdit: boolean;
};

/**
 * Which projects use a memory, how each one uses it, and its place among the project's memories.
 * Changes are kept in the dialog until Save writes them all together.
 */
export function TmProjectsDialog({
  open,
  onOpenChange,
  ...props
}: DialogProps & { open: boolean; onOpenChange: (open: boolean) => void }) {
  const intl = useIntl();
  const { organizationSlug, memory } = props;
  const { client: goSvcClient } = useGoSvcClient();
  // A new number starts the form again from the saved projects.
  const [formVersion, setFormVersion] = useState(0);
  const projectsQuery = useQuery({
    queryKey: tmProjectsQueryKey(organizationSlug, memory.id),
    queryFn: async () => {
      const body = await goSvcClient.memory.projects.list(organizationSlug, memory.id);
      return body.projects;
    },
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="2xl" scroll="body">
        <DialogHeader>
          <DialogTitle>
            <FormattedMessage {...messages.title} values={{ memoryName: memory.name }} />
          </DialogTitle>
          <DialogDescription>
            <FormattedMessage {...messages.description} />
          </DialogDescription>
        </DialogHeader>
        {projectsQuery.data ? (
          <TmProjectsForm
            key={formVersion}
            {...props}
            projects={projectsQuery.data}
            onStale={async () => {
              await projectsQuery.refetch();
              setFormVersion((version) => version + 1);
            }}
            onClose={() => onOpenChange(false)}
          />
        ) : projectsQuery.isError ? (
          <LoadError
            size="compact"
            title={goSvcErrorMessage(projectsQuery.error, intl.formatMessage(messages.loadFailed))}
            onRetry={() => void projectsQuery.refetch()}
            retrying={projectsQuery.isFetching}
          />
        ) : (
          <Spinner />
        )}
      </DialogContent>
    </Dialog>
  );
}

const TmProjectsForm = observer(function TmProjectsForm({
  organizationSlug,
  memory,
  canEdit,
  projects,
  onStale,
  onClose,
}: DialogProps & {
  projects: MemoryProject[];
  onStale: () => Promise<void>;
  onClose: () => void;
}) {
  const intl = useIntl();
  const headingId = useId();
  const queryClient = useQueryClient();
  const { client: goSvcClient } = useGoSvcClient();
  // Made once per opening, so a refetch behind the dialog does not drop unsaved changes.
  const [store] = useState(
    () => new TmProjectsDialogStore({ memoryId: memory.id, name: memory.name }, projects),
  );

  const save = useMutation({
    mutationFn: () =>
      goSvcClient.memory.projects.save(organizationSlug, memory.id, {
        attach: [...store.body.attach],
        update: [...store.body.update],
        detach: [...store.body.detach],
        orders: [...store.body.orders],
      }),
    onSuccess: async (body) => {
      queryClient.setQueryData(tmProjectsQueryKey(organizationSlug, memory.id), body.projects);
      toast.success(intl.formatMessage(messages.saved));
      onClose();
      await Promise.all([
        // The memories list shows how many projects use each memory.
        queryClient.invalidateQueries({ queryKey: ["translation-memories", organizationSlug] }),
        queryClient.invalidateQueries({
          queryKey: ["project-translation-memories", organizationSlug],
        }),
        queryClient.invalidateQueries({
          queryKey: ["translation-memory-assignable-projects", organizationSlug, memory.id],
        }),
      ]);
    },
    onError: async (error) => {
      if (error instanceof GoSvcClientError && error.code === "memory_projects_stale") {
        await onStale();
        toast.error(intl.formatMessage(messages.stale));
        return;
      }
      toast.error(goSvcErrorMessage(error, intl.formatMessage(messages.saveFailed)));
    },
  });

  return (
    <>
      <ScrollArea overscroll="contain" bleed="0.5u" height="fill">
        <Box display="flex" flexDirection="column" spacing="3u" paddingY="0.25u">
          {canEdit ? (
            <ProjectSearch organizationSlug={organizationSlug} memoryId={memory.id} store={store} />
          ) : null}
          <Box tagName="section" display="grid" spacing="1u" aria-labelledby={headingId}>
            <Title tagName="h3" id={headingId} typographyRole="group-title">
              <FormattedMessage {...messages.assigned} values={{ count: store.projects.length }} />
            </Title>
            {store.projects.length > 0 ? (
              <List variant="divided" density="compact" frame="outline">
                {store.projects.map((project) => (
                  <ProjectRow
                    key={project.projectId}
                    organizationSlug={organizationSlug}
                    memory={memory}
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
          <Alert intent="info" appearance="muted" announce="static">
            <InfoIcon />
            <AlertTitle>
              <FormattedMessage {...messages.priorityTitle} />
            </AlertTitle>
            <AlertDescription>
              <FormattedMessage {...messages.priorityDescription} />{" "}
              <FormattedMessage {...messages.accessDescription} />
            </AlertDescription>
          </Alert>
        </Box>
      </ScrollArea>
      {canEdit ? (
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose}>
            <FormattedMessage {...messages.cancel} />
          </Button>
          <Button
            type="button"
            pending={save.isPending}
            disabled={!store.isDirty}
            onClick={() => save.mutate()}
          >
            <FormattedMessage {...messages.save} />
          </Button>
        </DialogFooter>
      ) : null}
    </>
  );
});

function languagesLabel(targetLocales: readonly string[], intl: IntlShape) {
  if (targetLocales.length === 0) return intl.formatMessage(messages.noLanguages);
  return intl.formatList(
    targetLocales.map((locale) => formatLocaleDisplayName(intl, locale)),
    { type: "unit" },
  );
}

function useDelayed(value: string, delayMs: number) {
  const [delayed, setDelayed] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDelayed(value), delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);
  return delayed;
}

const ProjectSearch = observer(function ProjectSearch({
  organizationSlug,
  memoryId,
  store,
}: {
  organizationSlug: string;
  memoryId: string;
  store: TmProjectsDialogStore;
}) {
  const intl = useIntl();
  const searchId = useId();
  const { client: goSvcClient } = useGoSvcClient();
  const search = useDelayed(store.search.trim(), SEARCH_DELAY_MS);
  const query = useQuery({
    queryKey: ["translation-memory-assignable-projects", organizationSlug, memoryId, search],
    queryFn: ({ signal }) =>
      goSvcClient.memory.projects.listAssignable(
        organizationSlug,
        memoryId,
        { search: search || undefined },
        { signal },
      ),
    placeholderData: keepPreviousData,
  });
  const found = query.data?.projects ?? [];
  const matches = store.assignable(found);
  const shown = matches.slice(0, SHOWN_ASSIGNABLE_PROJECTS);
  // The server counts every match but sends only the first ones.
  const more = matches.length - shown.length + ((query.data?.total ?? 0) - found.length);

  return (
    <Box display="grid" spacing="1u">
      <Field density="compact">
        <FieldLabel htmlFor={searchId}>
          <FormattedMessage {...messages.search} />
        </FieldLabel>
        <SearchField
          id={searchId}
          value={store.search}
          pending={query.isFetching}
          onValueChange={(value) => store.setSearch(value)}
        />
      </Field>
      {query.isError ? (
        <LoadError
          size="compact"
          title={goSvcErrorMessage(query.error, intl.formatMessage(messages.searchFailed))}
          onRetry={() => void query.refetch()}
          retrying={query.isFetching}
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
                  <Text tagName="span" lineClamp={1} size="inherit">
                    {project.projectName}
                  </Text>
                </Button>
                <Text
                  tagName="span"
                  id={`${searchId}-${project.projectId}`}
                  lineClamp={1}
                  size="small"
                  tone="subtle"
                >
                  {`${languagesLabel(project.targetLocales, intl)} · ${intl.formatMessage(
                    messages.otherMemories,
                    { count: project.memories.length },
                  )}`}
                </Text>
              </Row>
            </ListItem>
          ))}
        </List>
      ) : query.isSuccess ? (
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
  organizationSlug,
  memory,
  canEdit,
  disabled,
  store,
  project,
}: {
  organizationSlug: string;
  memory: DialogProps["memory"];
  canEdit: boolean;
  disabled: boolean;
  store: TmProjectsDialogStore;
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
          <Column alignY="start">
            <OrgNavLink
              href={`/org/${organizationSlug}/projects/${projectId}`}
              className="text-sm font-medium break-words text-foreground hover:underline"
            >
              {projectName}
            </OrgNavLink>
            <Text size="small" wrapStyle="pretty" tone="subtle">
              {languagesLabel(project.targetLocales, intl)}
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
          <Row spacing="1.5u" alignY="center" width="auto">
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
            <DotsSixVerticalIcon className="size-4" />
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
