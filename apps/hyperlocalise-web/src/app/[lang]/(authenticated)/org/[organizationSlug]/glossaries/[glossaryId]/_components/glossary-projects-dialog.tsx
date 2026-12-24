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
import { useId, useState } from "react";
import {
  CaretDownIcon,
  CaretUpIcon,
  DotsSixVerticalIcon,
  FolderSimpleIcon,
  PlusIcon,
} from "@phosphor-icons/react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { observer } from "mobx-react-lite";
import { Reorder, useDragControls } from "motion/react";
import { FormattedMessage, useIntl, type IntlShape } from "react-intl";
import { toast } from "sonner";

import { ScrollArea } from "@/components/ui/scroll-area";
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
import { Row } from "@/components/ui/layout/row";
import { Box } from "@/components/ui/layout/box";
import { Column } from "@/components/ui/layout/column";
import { Text, Title } from "@/components/ui/typography";
import type { GlossaryProject } from "@/lib/go-svc/go-svc-client.types";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { formatLocaleDisplayName } from "@/lib/i18n/locale-display-names.messages";
import { cn } from "@/lib/primitives/cn";
import { List, ListItem } from "@/components/ui/list";
import { Rows } from "@/components/ui/layout/rows";
import { SearchField } from "@/components/ui/search-field";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

import {
  GlossaryProjectsDialogStore,
  projectLanguageCoverage,
  type AssignableProject,
  type GlossaryInOrder,
  type ProjectDraft,
} from "../store/glossary-projects-dialog-store";
import { glossaryProjectsDialogMessages as messages } from "./glossary-projects-dialog.messages";
import { invalidateGlossaryContents } from "./invalidate-glossary";

/** Projects offered before the person has to search. */
const SHOWN_ASSIGNABLE_PROJECTS = 5;

type DialogProps = {
  organizationSlug: string;
  glossaryId: string;
  /** The languages the glossary has terms in. */
  glossaryLocales: string[];
  projects: GlossaryProject[];
  assignable: AssignableProject[];
};

/** Sets which projects use a glossary, and its place among their glossaries, in one save. */
export function GlossaryProjectsDialog({
  open,
  onOpenChange,
  ...props
}: DialogProps & { open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="xl" scroll="body">
        <DialogHeader>
          <DialogTitle>
            <FormattedMessage {...messages.manage} />
          </DialogTitle>
          <DialogDescription>
            <FormattedMessage {...messages.description} />
          </DialogDescription>
        </DialogHeader>
        <GlossaryProjectsForm {...props} onClose={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

const GlossaryProjectsForm = observer(function GlossaryProjectsForm({
  organizationSlug,
  glossaryId,
  glossaryLocales,
  projects,
  assignable,
  onClose,
}: DialogProps & { onClose: () => void }) {
  const intl = useIntl();
  const searchId = useId();
  const queryClient = useQueryClient();
  const { client: goSvcClient } = useGoSvcClient();
  // Made once per opening, so a refetch behind the dialog does not drop unsaved changes.
  const [store] = useState(() => new GlossaryProjectsDialogStore(projects));
  const matches = store.assignable(assignable);
  const shown = matches.slice(0, SHOWN_ASSIGNABLE_PROJECTS);

  const save = useMutation({
    mutationFn: () => goSvcClient.glossary.projects.save(organizationSlug, glossaryId, store.body),
    onSuccess: () => {
      toast.success(intl.formatMessage(messages.saved));
      onClose();
    },
    onError: (error) =>
      toast.error(goSvcErrorMessage(error, intl.formatMessage(messages.saveFailed))),
    onSettled: () => invalidateGlossaryContents(queryClient, organizationSlug, glossaryId),
  });

  return (
    <>
      <ScrollArea overscroll="contain" bleed="0.5u" height="fill">
        <Box display="flex" flexDirection="column" spacing="2.5u" paddingY="0.25u">
          <Box display="grid" spacing="1u">
            <Field density="compact">
              <FieldLabel htmlFor={searchId}>
                <FormattedMessage {...messages.search} />
              </FieldLabel>
              <SearchField
                id={searchId}
                value={store.search}
                onValueChange={(value) => store.setSearch(value)}
              />
            </Field>
            {shown.length > 0 ? (
              <List spacing="0.25u">
                {shown.map((project) => (
                  <ListItem key={project.id}>
                    <Button
                      type="button"
                      variant="ghost"
                      width="full"
                      align="start"
                      className="font-normal"
                      aria-label={intl.formatMessage(messages.add, { name: project.name })}
                      onClick={() => store.add(project)}
                    >
                      <PlusIcon data-icon="inline-start" />
                      <Text tagName="span" lineClamp={1} size="inherit">
                        {project.name}
                      </Text>
                    </Button>
                  </ListItem>
                ))}
              </List>
            ) : (
              <Text size="small" tone="subtle">
                <FormattedMessage
                  {...(store.search.trim() ? messages.noResults : messages.noAvailable)}
                />
              </Text>
            )}
            {matches.length > shown.length ? (
              <Text size="small" tone="subtle">
                <FormattedMessage
                  {...messages.moreResults}
                  values={{ count: matches.length - shown.length }}
                />
              </Text>
            ) : null}
          </Box>

          <Box
            tagName="section"
            display="grid"
            spacing="1u"
            aria-labelledby={`${searchId}-assigned`}
          >
            <Title tagName="h3" id={`${searchId}-assigned`} size="xxsmall" weight="medium">
              <FormattedMessage {...messages.assigned} />
            </Title>
            {store.projects.length > 0 ? (
              <List variant="divided" density="compact" frame="outline">
                {store.projects.map((project) => (
                  <ProjectRow
                    key={project.projectId}
                    store={store}
                    project={project}
                    glossaryId={glossaryId}
                    glossaryLocales={glossaryLocales}
                  />
                ))}
              </List>
            ) : (
              <Text size="small" tone="subtle">
                <FormattedMessage {...messages.empty} />
              </Text>
            )}
          </Box>
        </Box>
      </ScrollArea>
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
    </>
  );
});

/** Which of a project's languages the glossary covers, such as "Spanish missing · French covered". */
export function projectCoverageLabel(
  targetLocales: string[],
  glossaryLocales: string[],
  intl: IntlShape,
) {
  if (targetLocales.length === 0) return intl.formatMessage(messages.noLanguages);
  const { covered, missing } = projectLanguageCoverage(targetLocales, glossaryLocales);
  const names = (locales: string[]) =>
    intl.formatList(
      locales.map((locale) => formatLocaleDisplayName(intl, locale)),
      { type: "conjunction" },
    );
  if (missing.length === 0) return intl.formatMessage(messages.coverageAll);
  if (covered.length === 0) {
    return intl.formatMessage(messages.coverageNone, { missing: names(missing) });
  }
  return intl.formatMessage(messages.coverageSome, {
    missing: names(missing),
    covered: names(covered),
  });
}

/** A glossary's place among a project's glossaries, such as "Priority 2 of 3". */
export function projectPriorityLabel(
  order: readonly { glossaryId: string }[],
  glossaryId: string,
  intl: IntlShape,
) {
  if (order.length <= 1) return intl.formatMessage(messages.onlyGlossary);
  return intl.formatMessage(messages.priority, {
    rank: order.findIndex((glossary) => glossary.glossaryId === glossaryId) + 1,
    total: order.length,
  });
}

const ProjectRow = observer(function ProjectRow({
  store,
  project,
  glossaryId,
  glossaryLocales,
}: {
  store: GlossaryProjectsDialogStore;
  project: ProjectDraft;
  glossaryId: string;
  glossaryLocales: string[];
}) {
  const intl = useIntl();
  const expanded = store.expandedProjectId === project.projectId;
  const canOrder = project.order.length > 1;

  return (
    <ListItem>
      <Rows spacing="1.5u">
        <Row spacing="1.5u" alignY="start" width="auto">
          <FolderSimpleIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
          <Column alignY="start">
            <Text size="small" weight="medium" breakBehavior="anywhere">
              {project.projectName}
            </Text>
            <Text size="small" wrapStyle="pretty" tone="subtle">
              {project.isNew
                ? intl.formatMessage(messages.newProjectHelp)
                : projectCoverageLabel(project.targetLocales, glossaryLocales, intl)}
            </Text>
          </Column>
          {project.isNew ? (
            <Badge variant="secondary">
              <FormattedMessage {...messages.newProject} />
            </Badge>
          ) : canOrder ? (
            <Button
              type="button"
              variant="quiet"
              size="xs"
              aria-expanded={expanded}
              aria-label={intl.formatMessage(messages.showOrder, { name: project.projectName })}
              onClick={() => store.toggleExpanded(project.projectId)}
            >
              {projectPriorityLabel(project.order, glossaryId, intl)}
              <CaretDownIcon
                data-icon="inline-end"
                className={cn("transition-transform", expanded && "rotate-180")}
              />
            </Button>
          ) : (
            <Box
              tagName="span"
              flexSize="fixed"
              paddingY="0.25u"
              textSize="xsmall"
              textTone="subtle"
            >
              <FormattedMessage {...messages.onlyGlossary} />
            </Box>
          )}
          <Button
            type="button"
            variant="quiet"
            size="xs"
            aria-label={intl.formatMessage(messages.removeLabel, { name: project.projectName })}
            onClick={() => store.remove(project.projectId)}
          >
            <FormattedMessage {...messages.remove} />
          </Button>
        </Row>
        {expanded && canOrder ? (
          <div className="grid gap-2 ps-7">
            <Text size="small" wrapStyle="pretty" tone="subtle">
              <FormattedMessage {...messages.orderHelp} />
            </Text>
            <Reorder.Group
              as="ol"
              axis="y"
              values={project.order}
              onReorder={(order: GlossaryInOrder[]) => store.setOrder(project.projectId, order)}
              className="grid gap-1.5"
            >
              {project.order.map((glossary, index) => (
                <GlossaryOrderItem
                  key={glossary.glossaryId}
                  glossary={glossary}
                  rank={index + 1}
                  total={project.order.length}
                  isCurrent={glossary.glossaryId === glossaryId}
                  onMove={(offset) => store.move(project.projectId, glossary.glossaryId, offset)}
                />
              ))}
            </Reorder.Group>
          </div>
        ) : null}
      </Rows>
    </ListItem>
  );
});

function GlossaryOrderItem({
  glossary,
  rank,
  total,
  isCurrent,
  onMove,
}: {
  glossary: GlossaryInOrder;
  rank: number;
  total: number;
  isCurrent: boolean;
  onMove: (offset: -1 | 1) => void;
}) {
  const intl = useIntl();
  const controls = useDragControls();
  const { name } = glossary;

  return (
    <Reorder.Item
      as="li"
      value={glossary}
      dragListener={false}
      dragControls={controls}
      className={cn(
        "flex items-center gap-2 rounded-lg border border-border bg-background px-2 py-1.5 text-sm",
        isCurrent && "border-primary-border bg-primary-muted",
      )}
    >
      <Tooltip>
        <TooltipTrigger
          render={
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
          <FormattedMessage {...messages.thisGlossary} />
        </Text>
      ) : null}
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
    </Reorder.Item>
  );
}
