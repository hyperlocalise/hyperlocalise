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
import { Language } from "@/components/ui/language";
import {
  BranchesIcon,
  ContentEditorIcon,
  ProjectFilesIcon,
  SettingsIcon,
} from "@/components/ui/app-icons";
import Link from "next/link";
import { useMemo, useState, type ReactNode } from "react";
import {
  ArrowRightIcon,
  CaretDownIcon,
  CheckIcon,
  DatabaseIcon,
  EyeIcon,
  GitBranchIcon,
  PlusCircleIcon,
  PlusIcon,
  SidebarSimpleIcon,
} from "@phosphor-icons/react";
import { useQuery } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";

import { buildProjectPath } from "@/components/app-shell/navigation-config";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { List } from "@/components/ui/list";
import { Box } from "@/components/ui/layout/box";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Button } from "@/components/ui/button";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import {
  createPopoverController,
  Popover,
  PopoverContent,
  PopoverTrigger,
  type PopoverController,
} from "@/components/ui/popover";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Text, Title } from "@/components/ui/typography";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { formatTmsUserConnectProviderLabel } from "@/lib/providers/credentials/tms-user-connection-shared";
import { RelativeTime } from "@/components/ui/relative-time";
import { SearchField } from "@/components/ui/search-field";

import {
  ProjectDueDateButton,
  ProjectDueDate,
} from "@/packages/projects/tracking-projects/project-due-date";
import type { ProjectListRow } from "@/packages/projects/tracking-projects/project-list";
import { withBranchParam } from "./project-locale-progress-list-model";
import { projectProviderBranchesQueryKey } from "../files/_components/project-files-branch-filter";

import { projectOverviewHeaderMessages as messages } from "./project-overview-header.messages";

export type ProjectOverviewHeaderMode = "edit" | "view-only" | "setup" | "tms" | "tms-disconnected";

export function useProjectBranchOptions(
  organizationSlug: string,
  projectId: string,
  enabled: boolean,
) {
  const { client, loading } = useGoSvcClient();
  return useQuery({
    queryKey: projectProviderBranchesQueryKey(organizationSlug, projectId),
    enabled: enabled && !loading,
    queryFn: async () =>
      (await client.projectBranch.pickerOptions(organizationSlug, projectId)).branches,
  });
}

/** The branch the overview shows: the picked one, else the first, which go-svc lists as default. */
export function resolveCurrentBranch(
  branches: readonly { name: string }[],
  selectedBranch: string | null,
) {
  return selectedBranch ?? branches[0]?.name ?? null;
}

function BranchSwitcher({
  organizationSlug,
  projectId,
  branches,
  currentBranch,
  onSelect,
  branchController,
}: {
  branchController: PopoverController;
  organizationSlug: string;
  projectId: string;
  branches: readonly { name: string; title: string | null }[];
  currentBranch: string;
  onSelect: (branch: string) => void;
}) {
  const intl = useIntl();
  const [query, setQuery] = useState("");
  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return needle
      ? branches.filter(
          (branch) =>
            branch.name.toLowerCase().includes(needle) ||
            branch.title?.toLowerCase().includes(needle),
        )
      : branches;
  }, [branches, query]);

  return (
    <Popover
      controller={branchController}
      presentation="auto"
      onOpenChange={(open) => {
        if (!open) setQuery("");
      }}
    >
      <PopoverTrigger
        render={<Button type="button" variant="quiet" size="sm" flushStart />}
        aria-label={intl.formatMessage(messages.switchBranchLabel, { branch: currentBranch })}
      >
        <GitBranchIcon className="size-3.5" data-icon="inline-start" />
        <Text tagName="span" maxWidth="10rem" lineClamp={1} size="inherit">
          {currentBranch}
        </Text>
        <CaretDownIcon className="size-3" />
      </PopoverTrigger>
      <PopoverContent align="start" sideOffset={6} padding="1u" spacing="0">
        <Box paddingBottom="0.5u">
          <SearchField
            autoFocus
            value={query}
            onValueChange={setQuery}
            placeholder={intl.formatMessage(messages.searchBranches)}
            label={intl.formatMessage(messages.searchBranches)}
            size="sm"
          />
        </Box>
        <ScrollArea maxHeight="medium">
          <List spacing="0">
            {visible.map((branch) => {
              const isCurrent = branch.name === currentBranch;
              return (
                <Box tagName="li" key={branch.name}>
                  <button
                    type="button"
                    aria-current={isCurrent ? "true" : undefined}
                    onClick={() => {
                      if (!isCurrent) onSelect(branch.name);
                      branchController.close();
                    }}
                    className="group flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-start text-sm outline-none hover:bg-accent focus-visible:bg-accent"
                  >
                    <GitBranchIcon className="size-4 shrink-0 text-muted-foreground" />
                    <Text tagName="span" size="small" lineClamp={1} minWidth="0" flexSize="grow">
                      {branch.title ?? branch.name}
                    </Text>
                    {isCurrent ? (
                      <Text tagName="span" size="xsmall" weight="medium" tone="info">
                        <Row tagName="span" spacing="0.5u" alignY="center" width="auto">
                          <FormattedMessage {...messages.currentBranch} />
                          <CheckIcon className="size-3.5" />
                        </Row>
                      </Text>
                    ) : (
                      // oxlint-disable-next-line hyperlocalise/no-raw-html -- shows on the row under the pointer
                      <span className="opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100">
                        <Text tagName="span" size="xsmall" weight="medium" tone="info">
                          <Row tagName="span" spacing="0.5u" alignY="center" width="auto">
                            <FormattedMessage {...messages.switchBranch} />
                            <ArrowRightIcon className="size-3" />
                          </Row>
                        </Text>
                      </span>
                    )}
                  </button>
                </Box>
              );
            })}
            {visible.length === 0 ? (
              <Box tagName="li" paddingX="1.5u" paddingY="1u" textSize="small" textTone="subtle">
                <FormattedMessage {...messages.noBranches} />
              </Box>
            ) : null}
          </List>
        </ScrollArea>
        <Box paddingTop="0.5u">
          <Box border="top" borderTone="faint" paddingTop="0.5u">
            <Link
              href={buildProjectPath(organizationSlug, projectId, "branches")}
              className="inline-flex w-full items-center gap-1 rounded-xl px-2.5 py-2 text-sm font-medium text-primary hover:bg-accent"
            >
              <FormattedMessage {...messages.manageBranches} />
              <ArrowRightIcon className="size-3.5" />
            </Link>
          </Box>
        </Box>
      </PopoverContent>
    </Popover>
  );
}

function Dot() {
  return (
    <Text tagName="span" aria-hidden tone="subtlest" size="inherit">
      ·
    </Text>
  );
}

export type ProjectOverviewHeaderProps = {
  organizationSlug: string;
  projectId: string;
  project: ProjectListRow | null;
  isLoading: boolean;
  isError: boolean;
  isRetrying: boolean;
  onRetry: () => void;
  mode: ProjectOverviewHeaderMode;
  showOpenEditor: boolean;
  branches: readonly { name: string; title: string | null }[];
  currentBranch: string | null;
  /** A non-default branch to keep in the editor and files links; null on the default branch. */
  linkBranch?: string | null;
  onBranchChange: (branch: string) => void;
  onCreateJob: () => void;
  /** Beside the New job button, after it made jobs. */
  jobsCreated?: ReactNode;
  /** Saves when the whole project is due. Left out for people who can't change the project. */
  onDueDateChange?: (dueAt: string | null) => void;
  isSavingDueDate?: boolean;
  /** Shown under the due date. */
  dueDateFailure?: ReactNode;
  /** "Saved" beside the due date. */
  dueDateMark?: ReactNode;
};

export function ProjectOverviewHeader({
  organizationSlug,
  projectId,
  project,
  isLoading,
  isError,
  isRetrying,
  onRetry,
  mode,
  showOpenEditor,
  branches,
  currentBranch,
  linkBranch = null,
  onBranchChange,
  onCreateJob,
  jobsCreated,
  onDueDateChange,
  isSavingDueDate = false,
  dueDateFailure,
  dueDateMark,
}: ProjectOverviewHeaderProps) {
  const intl = useIntl();
  const [branchController] = useState(() => createPopoverController());
  const filesHref = withBranchParam(
    buildProjectPath(organizationSlug, projectId, "files"),
    linkBranch,
  );
  const editorHref = withBranchParam(
    buildProjectPath(organizationSlug, projectId, "strings"),
    linkBranch,
  );
  const settingsHref = buildProjectPath(organizationSlug, projectId, "settings");
  const title = isError
    ? intl.formatMessage(messages.fallbackTitle)
    : (project?.name ?? intl.formatMessage(messages.fallbackName));
  const source = project?.sourceLocale ? (
    <Language locale={project.sourceLocale} show="name" />
  ) : (
    "—"
  );
  const providerLabel =
    project?.externalProviderKind &&
    (project.externalProviderKind === "crowdin" ||
      project.externalProviderKind === "phrase" ||
      project.externalProviderKind === "lokalise")
      ? formatTmsUserConnectProviderLabel(project.externalProviderKind)
      : project?.externalProviderKind;
  const isTms = mode === "tms" || mode === "tms-disconnected";
  const canCreateJob = mode === "edit" || mode === "tms";
  const showBranch = !isTms && currentBranch !== null && branches.length > 0;

  const meta = project ? (
    <Row
      spacing="1u"
      spacingY="0.5u"
      alignY="center"
      wrap="wrap"
      constrainChildren={false}
      textSize="small"
      textTone="subtle"
    >
      {isTms ? (
        <Box tagName="span" display="inline-flex" alignY="center" spacing="1u">
          <DatabaseIcon className="size-3.5" />
          {providerLabel}
        </Box>
      ) : showBranch ? (
        <BranchSwitcher
          organizationSlug={organizationSlug}
          projectId={projectId}
          branches={branches}
          currentBranch={currentBranch}
          onSelect={onBranchChange}
          branchController={branchController}
        />
      ) : null}
      {isTms || showBranch ? <Dot /> : null}
      {mode === "setup" ? (
        <>
          <Text tagName="span" size="inherit">
            <FormattedMessage {...messages.sourceOnly} values={{ source }} />
          </Text>
          <Dot />
          <Text tagName="span" size="inherit">
            <FormattedMessage {...messages.noFilesYet} />
          </Text>
        </>
      ) : (
        <>
          <Text tagName="span" size="inherit">
            <FormattedMessage
              {...messages.localeRoute}
              values={{ source, count: project.targetLocales.length }}
            />
          </Text>
          {project.lastSyncedAt ? (
            <>
              <Dot />
              <Text tagName="span" size="inherit">
                <FormattedMessage
                  {...(isTms && project.lastSyncErrorAt ? messages.lastSynced : messages.synced)}
                  values={{ when: <RelativeTime value={project.lastSyncedAt} /> }}
                />
              </Text>
            </>
          ) : null}
        </>
      )}
      {!isTms && (onDueDateChange || project.dueAt) ? (
        <>
          <Dot />
          {onDueDateChange ? (
            <ProjectDueDateButton
              project={project}
              disabled={isSavingDueDate}
              onChange={onDueDateChange}
            />
          ) : (
            <ProjectDueDate project={project} />
          )}
          {dueDateMark}
        </>
      ) : null}
    </Row>
  ) : null;

  const desktopActions = project ? (
    <Box
      flexSize="fixed"
      flexWrap="wrap"
      alignY="center"
      spacing="1u"
      hideBelow="small"
      display="flex"
    >
      {mode === "setup" ? (
        <Button render={<Link href={settingsHref} />} variant="outline">
          <SettingsIcon data-icon="inline-start" />
          <FormattedMessage {...messages.projectSettings} />
        </Button>
      ) : (
        <>
          {showOpenEditor && mode === "edit" ? (
            <Button render={<Link href={editorHref} />} variant="outline">
              <FormattedMessage {...messages.openEditor} />
            </Button>
          ) : (
            <Button render={<Link href={filesHref} />} variant="outline">
              <FormattedMessage {...messages.viewFiles} />
            </Button>
          )}
          {jobsCreated}
          {canCreateJob ? (
            <Button type="button" variant="outline" onClick={onCreateJob}>
              <PlusIcon data-icon="inline-start" />
              <FormattedMessage {...messages.createJob} />
            </Button>
          ) : null}
          {mode === "view-only" ? (
            <Tooltip>
              <TooltipTrigger
                render={
                  <span
                    tabIndex={0}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-muted px-3 text-sm font-medium text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                  />
                }
              >
                <EyeIcon className="size-4" />
                <FormattedMessage {...messages.viewOnly} />
              </TooltipTrigger>
              <TooltipContent side="bottom">
                <FormattedMessage {...messages.viewOnlyHint} />
              </TooltipContent>
            </Tooltip>
          ) : null}
        </>
      )}
    </Box>
  ) : null;

  return (
    <Rows spacing="1.5u" tagName="header">
      {/* Narrow screens: a compact bar with every project action in one sheet. */}
      <Box
        display="flex"
        alignY="center"
        alignX="spaceBetween"
        spacing="1u"
        border="bottom"
        borderTone="faint"
        paddingBottom="1.5u"
        hideAbove="small"
      >
        <Row spacing="1u" alignY="center" width="content">
          <SidebarSimpleIcon className="size-4 text-muted-foreground" aria-hidden />
          <Text tagName="span" size="small" weight="medium">
            <FormattedMessage {...messages.mobileTitle} />
          </Text>
        </Row>
        {jobsCreated ? <Box pushToEnd>{jobsCreated}</Box> : null}
        {project ? (
          <DropdownMenu presentation="auto">
            <DropdownMenuTrigger render={<Button type="button" variant="outline" size="sm" />}>
              <FormattedMessage {...messages.actions} />
              <CaretDownIcon data-icon="inline-end" />
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="end"
              sideOffset={6}
              aria-label={intl.formatMessage(messages.projectActions)}
            >
              <Box paddingX="1.5u" paddingTop="1u" paddingBottom="0.5u">
                <Text weight="bold">
                  <FormattedMessage {...messages.projectActions} />
                </Text>
              </Box>
              {canCreateJob ? (
                <DropdownMenuItem onSelect={onCreateJob}>
                  <PlusCircleIcon />
                  <FormattedMessage {...messages.createJob} />
                </DropdownMenuItem>
              ) : null}
              {showOpenEditor && !isTms ? (
                <DropdownMenuItem render={<Link href={editorHref} />}>
                  <ContentEditorIcon />
                  <FormattedMessage
                    {...(mode === "view-only" ? messages.viewStrings : messages.openEditor)}
                  />
                </DropdownMenuItem>
              ) : null}
              <DropdownMenuItem render={<Link href={filesHref} />}>
                <ProjectFilesIcon />
                <FormattedMessage {...messages.viewFiles} />
              </DropdownMenuItem>
              {showBranch ? (
                <DropdownMenuItem
                  onSelect={() => {
                    // Let the sheet close before the branch list opens in its place.
                    window.setTimeout(() => void branchController.open(), 0);
                  }}
                >
                  <BranchesIcon />
                  <FormattedMessage {...messages.switchBranchItem} />
                </DropdownMenuItem>
              ) : null}
              <DropdownMenuItem render={<Link href={settingsHref} />}>
                <SettingsIcon />
                <FormattedMessage {...messages.projectSettings} />
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null}
      </Box>

      <Row
        spacing="3u"
        spacingY="1.5u"
        alignX="spaceBetween"
        alignY="start"
        wrap="wrap"
        constrainChildren={false}
      >
        <Rows spacing="0.5u" minWidth="0">
          <Title tagName="h1" typographyRole="page-title" lineClamp={1}>
            {title}
          </Title>
          {isLoading ? (
            <Text tagName="span" size="small" tone="subtle" role="status">
              <FormattedMessage {...messages.loadingProject} />
            </Text>
          ) : null}
          {meta}
          {dueDateFailure}
          {isError ? (
            <Row spacing="1u" wrap="wrap" alignY="center">
              <Text tagName="span" size="small" tone="subtle">
                <FormattedMessage {...messages.loadError} />
              </Text>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={onRetry}
                disabled={isRetrying}
              >
                <FormattedMessage {...messages.retry} />
              </Button>
            </Row>
          ) : null}
        </Rows>
        {isLoading ? <Skeleton height={9} width={56} hideBelow="small" /> : desktopActions}
      </Row>
    </Rows>
  );
}
