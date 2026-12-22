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
import Link from "next/link";
import { useMemo, useState } from "react";
import {
  ArrowRightIcon,
  CaretDownIcon,
  CheckIcon,
  DatabaseIcon,
  EyeIcon,
  FileTextIcon,
  GearSixIcon,
  GitBranchIcon,
  NotePencilIcon,
  PlusCircleIcon,
  PlusIcon,
  SidebarSimpleIcon,
} from "@phosphor-icons/react";
import { useQuery } from "@tanstack/react-query";
import { Menu, MenuContent, MenuItem, MenuTrigger } from "@ui-sdk/react/menu";
import {
  createPopoverController,
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@ui-sdk/react/popover";
import { FormattedMessage, useIntl } from "react-intl";

import { buildProjectPath } from "@/components/app-shell/navigation-config";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Text, TypographyH1 } from "@/components/ui/typography";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { formatLocaleDisplayName } from "@/lib/i18n/locale-display-names.messages";
import { cn } from "@/lib/primitives/cn";
import { formatTmsUserConnectProviderLabel } from "@/lib/providers/credentials/tms-user-connection-shared";

import { formatRelativeTimestamp } from "../../../_components/workspace-files-shared";
import type { ProjectListRow } from "../../_components/project-list";
import { withBranchParam } from "./project-locale-progress-list-model";
import { projectProviderBranchesQueryKey } from "../files/_components/project-files-branch-filter";

import { MENU_CONTENT_CLASS_NAME, MENU_ITEM_CLASS_NAME } from "./project-overview-languages";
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

type BranchController = ReturnType<typeof createPopoverController<unknown, string>>;

function BranchSwitcher({
  organizationSlug,
  projectId,
  branches,
  currentBranch,
  onSelect,
  branchController,
}: {
  branchController: BranchController;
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
        className="inline-flex items-center gap-1.5 rounded-md px-1 py-0.5 text-sm text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring data-open:bg-muted data-open:text-foreground"
        aria-label={intl.formatMessage(messages.switchBranchLabel, { branch: currentBranch })}
      >
        <GitBranchIcon className="size-3.5" />
        <span className="max-w-40 truncate">{currentBranch}</span>
        <CaretDownIcon className="size-3" />
      </PopoverTrigger>
      <PopoverContent
        align="start"
        sideOffset={6}
        className={cn(MENU_CONTENT_CLASS_NAME, "w-72 p-2")}
      >
        <Input
          autoFocus
          value={query}
          onChange={(event) => setQuery(event.currentTarget.value)}
          placeholder={intl.formatMessage(messages.searchBranches)}
          aria-label={intl.formatMessage(messages.searchBranches)}
          size="sm"
          className="mb-1"
        />
        <ul className="flex max-h-64 flex-col overflow-y-auto" role="list">
          {visible.map((branch) => {
            const isCurrent = branch.name === currentBranch;
            return (
              <li key={branch.name}>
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
                  <Text tagName="span" size="small" lineClamp={1} className="min-w-0 flex-1">
                    {branch.title ?? branch.name}
                  </Text>
                  {isCurrent ? (
                    <Text
                      tagName="span"
                      size="xsmall"
                      weight="medium"
                      tone="info"
                      className="inline-flex items-center gap-1"
                    >
                      <FormattedMessage {...messages.currentBranch} />
                      <CheckIcon className="size-3.5" />
                    </Text>
                  ) : (
                    <Text
                      tagName="span"
                      size="xsmall"
                      weight="medium"
                      tone="info"
                      className="inline-flex items-center gap-1 opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100"
                    >
                      <FormattedMessage {...messages.switchBranch} />
                      <ArrowRightIcon className="size-3" />
                    </Text>
                  )}
                </button>
              </li>
            );
          })}
          {visible.length === 0 ? (
            <li className="px-2.5 py-2 text-sm text-muted-foreground">
              <FormattedMessage {...messages.noBranches} />
            </li>
          ) : null}
        </ul>
        <div className="mt-1 border-t border-border/60 pt-1">
          <Link
            href={buildProjectPath(organizationSlug, projectId, "branches")}
            className="inline-flex w-full items-center gap-1 rounded-xl px-2.5 py-2 text-sm font-medium text-primary hover:bg-accent"
          >
            <FormattedMessage {...messages.manageBranches} />
            <ArrowRightIcon className="size-3.5" />
          </Link>
        </div>
      </PopoverContent>
    </Popover>
  );
}

function Dot() {
  return (
    <span aria-hidden className="text-muted-foreground/60">
      ·
    </span>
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
  const sourceLabel = project?.sourceLocale
    ? formatLocaleDisplayName(intl, project.sourceLocale)
    : null;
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
    <Text
      tagName="div"
      size="small"
      tone="subtle"
      className="flex flex-wrap items-center gap-x-2 gap-y-1"
    >
      {isTms ? (
        <span className="inline-flex items-center gap-1.5">
          <DatabaseIcon className="size-3.5" />
          {providerLabel}
        </span>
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
          <span>
            <FormattedMessage {...messages.sourceOnly} values={{ source: sourceLabel ?? "—" }} />
          </span>
          <Dot />
          <span>
            <FormattedMessage {...messages.noFilesYet} />
          </span>
        </>
      ) : (
        <>
          <span>
            <FormattedMessage
              {...messages.localeRoute}
              values={{ source: sourceLabel ?? "—", count: project.targetLocales.length }}
            />
          </span>
          {project.lastSyncedAt ? (
            <>
              <Dot />
              <span
                title={intl.formatDate(project.lastSyncedAt, {
                  dateStyle: "medium",
                  timeStyle: "short",
                })}
              >
                <FormattedMessage
                  {...(isTms && project.lastSyncErrorAt ? messages.lastSynced : messages.synced)}
                  values={{ when: formatRelativeTimestamp(project.lastSyncedAt, intl) }}
                />
              </span>
            </>
          ) : null}
        </>
      )}
    </Text>
  ) : null;

  const desktopActions = project ? (
    <div className="hidden shrink-0 flex-wrap items-center gap-2 sm:flex">
      {mode === "setup" ? (
        <Button nativeButton={false} render={<Link href={settingsHref} />} variant="outline">
          <GearSixIcon data-icon="inline-start" />
          <FormattedMessage {...messages.projectSettings} />
        </Button>
      ) : (
        <>
          {showOpenEditor && mode === "edit" ? (
            <Button nativeButton={false} render={<Link href={editorHref} />} variant="outline">
              <FormattedMessage {...messages.openEditor} />
            </Button>
          ) : (
            <Button nativeButton={false} render={<Link href={filesHref} />} variant="outline">
              <FormattedMessage {...messages.viewFiles} />
            </Button>
          )}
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
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-muted px-3 text-sm font-medium text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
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
    </div>
  ) : null;

  return (
    <Rows spacing="1.5u" tagName="header">
      {/* Narrow screens: a compact bar with every project action in one sheet. */}
      <div className="flex items-center justify-between gap-2 border-b border-border/60 pb-3 sm:hidden">
        <Row spacing="1u" alignY="center" width="content">
          <SidebarSimpleIcon className="size-4 text-muted-foreground" aria-hidden />
          <Text tagName="span" size="small" weight="medium">
            <FormattedMessage {...messages.mobileTitle} />
          </Text>
        </Row>
        {project ? (
          <Menu presentation="auto">
            <MenuTrigger render={<Button type="button" variant="outline" size="sm" />}>
              <FormattedMessage {...messages.actions} />
              <CaretDownIcon data-icon="inline-end" />
            </MenuTrigger>
            <MenuContent
              align="end"
              sideOffset={6}
              aria-label={intl.formatMessage(messages.projectActions)}
              className={MENU_CONTENT_CLASS_NAME}
            >
              <Text weight="bold" className="px-3 pt-2 pb-1">
                <FormattedMessage {...messages.projectActions} />
              </Text>
              {canCreateJob ? (
                <MenuItem className={MENU_ITEM_CLASS_NAME} onSelect={onCreateJob}>
                  <PlusCircleIcon />
                  <FormattedMessage {...messages.createJob} />
                </MenuItem>
              ) : null}
              {showOpenEditor && !isTms ? (
                <MenuItem className={MENU_ITEM_CLASS_NAME} render={<Link href={editorHref} />}>
                  <NotePencilIcon />
                  <FormattedMessage
                    {...(mode === "view-only" ? messages.viewStrings : messages.openEditor)}
                  />
                </MenuItem>
              ) : null}
              <MenuItem className={MENU_ITEM_CLASS_NAME} render={<Link href={filesHref} />}>
                <FileTextIcon />
                <FormattedMessage {...messages.viewFiles} />
              </MenuItem>
              {showBranch ? (
                <MenuItem
                  className={MENU_ITEM_CLASS_NAME}
                  onSelect={() => {
                    // Let the sheet close before the branch list opens in its place.
                    window.setTimeout(() => void branchController.open(), 0);
                  }}
                >
                  <GitBranchIcon />
                  <FormattedMessage {...messages.switchBranchItem} />
                </MenuItem>
              ) : null}
              <MenuItem className={MENU_ITEM_CLASS_NAME} render={<Link href={settingsHref} />}>
                <GearSixIcon />
                <FormattedMessage {...messages.projectSettings} />
              </MenuItem>
            </MenuContent>
          </Menu>
        ) : null}
      </div>

      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="flex min-w-0 flex-col gap-1.5">
          <TypographyH1 lineClamp={1}>{title}</TypographyH1>
          {isLoading ? (
            <Text tagName="span" size="small" tone="subtle" role="status">
              <FormattedMessage {...messages.loadingProject} />
            </Text>
          ) : null}
          {meta}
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
        </div>
        {isLoading ? (
          <Skeleton height={9} width={56} className="hidden sm:block" />
        ) : (
          desktopActions
        )}
      </div>
    </Rows>
  );
}
