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
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import type { GlossaryProject } from "@/lib/go-svc/go-svc-client.types";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { formatLocaleDisplayName } from "@/lib/i18n/locale-display-names.messages";
import { cn } from "@/lib/primitives/cn";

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
      <DialogContent className="flex max-h-[min(85dvh,44rem)] flex-col sm:max-w-xl">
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
      <div className="-mx-1 grid min-h-0 flex-1 content-start gap-5 overflow-y-auto px-1 py-0.5">
        <div className="grid gap-2">
          <Field className="gap-1.5">
            <FieldLabel htmlFor={searchId}>
              <FormattedMessage {...messages.search} />
            </FieldLabel>
            <Input
              id={searchId}
              type="search"
              value={store.search}
              onChange={(event) => store.setSearch(event.currentTarget.value)}
            />
          </Field>
          {shown.length > 0 ? (
            <ul className="grid gap-0.5">
              {shown.map((project) => (
                <li key={project.id}>
                  <Button
                    type="button"
                    variant="ghost"
                    className="w-full justify-start font-normal"
                    aria-label={intl.formatMessage(messages.add, { name: project.name })}
                    onClick={() => store.add(project)}
                  >
                    <PlusIcon data-icon="inline-start" />
                    <span className="truncate">{project.name}</span>
                  </Button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-[13px] text-muted-foreground">
              <FormattedMessage
                {...(store.search.trim() ? messages.noResults : messages.noAvailable)}
              />
            </p>
          )}
          {matches.length > shown.length ? (
            <p className="text-[13px] text-muted-foreground">
              <FormattedMessage
                {...messages.moreResults}
                values={{ count: matches.length - shown.length }}
              />
            </p>
          ) : null}
        </div>

        <section className="grid gap-2" aria-labelledby={`${searchId}-assigned`}>
          <h3 id={`${searchId}-assigned`} className="text-sm font-medium">
            <FormattedMessage {...messages.assigned} />
          </h3>
          {store.projects.length > 0 ? (
            <ul className="divide-y divide-border rounded-lg border border-border">
              {store.projects.map((project) => (
                <ProjectRow
                  key={project.projectId}
                  store={store}
                  project={project}
                  glossaryId={glossaryId}
                  glossaryLocales={glossaryLocales}
                />
              ))}
            </ul>
          ) : (
            <p className="text-[13px] text-muted-foreground">
              <FormattedMessage {...messages.empty} />
            </p>
          )}
        </section>
      </div>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          <FormattedMessage {...messages.cancel} />
        </Button>
        <Button
          type="button"
          disabled={!store.isDirty || save.isPending}
          onClick={() => save.mutate()}
        >
          {save.isPending ? <Spinner data-icon="inline-start" /> : null}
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
    <li className="grid gap-3 px-3 py-2.5">
      <div className="flex items-start gap-3">
        <FolderSimpleIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium wrap-anywhere">{project.projectName}</p>
          <p className="text-[13px] text-pretty text-muted-foreground">
            {project.isNew
              ? intl.formatMessage(messages.newProjectHelp)
              : projectCoverageLabel(project.targetLocales, glossaryLocales, intl)}
          </p>
        </div>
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
          <span className="shrink-0 py-0.5 text-xs text-muted-foreground">
            <FormattedMessage {...messages.onlyGlossary} />
          </span>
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
      </div>
      {expanded && canOrder ? (
        <div className="grid gap-2 ps-7">
          <p className="text-[13px] text-pretty text-muted-foreground">
            <FormattedMessage {...messages.orderHelp} />
          </p>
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
    </li>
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
      <span
        aria-hidden
        title={intl.formatMessage(messages.drag, { name })}
        className="flex cursor-grab touch-none text-muted-foreground active:cursor-grabbing"
        onPointerDown={(event) => controls.start(event)}
      >
        <DotsSixVerticalIcon className="size-4" />
      </span>
      <span className="w-4 text-center text-xs text-muted-foreground tabular-nums">
        {intl.formatNumber(rank)}
      </span>
      <span className="min-w-0 flex-1 truncate">{name}</span>
      {isCurrent ? (
        <span className="shrink-0 text-xs text-primary">
          <FormattedMessage {...messages.thisGlossary} />
        </span>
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
