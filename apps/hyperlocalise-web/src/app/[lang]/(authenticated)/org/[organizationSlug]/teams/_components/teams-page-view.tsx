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
import type { ReactNode } from "react";
import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { PlusIcon, TrashIcon, DotsThreeCircleIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { TypographyP } from "@/components/ui/typography";
import { cn } from "@/lib/primitives/cn";
import { identityInitials, identityTintClass } from "@/lib/primitives/identity-visuals";

import { WorkspacePeopleNav } from "../../_components/workspace-people-nav";
import { PageHeader, WorkspacePageShell } from "../../_components/workspace-resource-shared";

import { TeamDialog } from "./team-dialog";
import type { TeamSummaryRow } from "./teams-api";
import { createEmptyTeamForm, createTeamFormFromSummary } from "./team-form";
import { getTeamRoleLabel, resolveTeamsListPageState } from "./teams-settings-view-model";
import { teamsPageViewMessages } from "./teams-page-view.messages";

export type TeamsLinkRenderer = (props: {
  href: string;
  children: ReactNode;
  className?: string;
}) => ReactNode;

const teamsTableColumns = "md:grid-cols-[minmax(0,1.5fr)_10rem_8rem_7rem_2.5rem]";

function defaultRenderTeamLink({ href, children, className }: Parameters<TeamsLinkRenderer>[0]) {
  return (
    <OrgNavLink href={href} className={className}>
      {children}
    </OrgNavLink>
  );
}

function TeamAvatar({ team }: { team: TeamSummaryRow }) {
  return (
    <div
      aria-hidden
      className={cn(
        "flex size-8 shrink-0 items-center justify-center rounded-lg text-xs font-semibold",
        identityTintClass(team.id),
      )}
    >
      {identityInitials(team.name).slice(0, 1)}
    </div>
  );
}

function TeamsTableHeader({ showActions }: { showActions: boolean }) {
  return (
    <div
      role="row"
      className={cn(
        "hidden gap-4 border-b border-border px-1 py-2.5 text-xs font-medium tracking-[0.08em] text-muted-foreground uppercase md:grid",
        teamsTableColumns,
      )}
    >
      <div role="columnheader">
        <FormattedMessage {...teamsPageViewMessages.columnTeam} />
      </div>
      <div role="columnheader">
        <FormattedMessage {...teamsPageViewMessages.columnSlug} />
      </div>
      <div role="columnheader">
        <FormattedMessage {...teamsPageViewMessages.columnYourRole} />
      </div>
      <div role="columnheader" className="text-right">
        <FormattedMessage {...teamsPageViewMessages.columnMembers} />
      </div>
      {showActions ? (
        <div role="columnheader" className="text-right">
          <span className="sr-only">
            <FormattedMessage {...teamsPageViewMessages.columnActions} />
          </span>
        </div>
      ) : null}
    </div>
  );
}

function TeamRowActions({
  team,
  organizationSlug,
  canManageTeams,
  isDeletingTeam,
  onEditTeam,
  onDeleteTeam,
}: {
  team: TeamSummaryRow;
  organizationSlug: string;
  canManageTeams: boolean;
  isDeletingTeam: boolean;
  onEditTeam: (team: TeamSummaryRow) => void;
  onDeleteTeam: (team: TeamSummaryRow) => void;
}) {
  const intl = useIntl();
  const teamHref = `/org/${organizationSlug}/teams/${team.id}`;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className={cn(
              "rounded-full text-muted-foreground hover:bg-accent/20 hover:text-foreground",
              "opacity-100 transition-opacity md:opacity-0 md:group-hover/row:opacity-100 md:group-focus-within/row:opacity-100",
              "data-popup-open:opacity-100 aria-expanded:opacity-100",
            )}
            aria-label={intl.formatMessage(teamsPageViewMessages.actionsForTeam, {
              teamName: team.name,
            })}
            disabled={isDeletingTeam}
          />
        }
      >
        <DotsThreeCircleIcon className="size-4" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-48">
        <DropdownMenuGroup>
          <DropdownMenuItem render={<OrgNavLink href={teamHref} />}>
            <FormattedMessage {...teamsPageViewMessages.openTeam} />
          </DropdownMenuItem>
          {canManageTeams ? (
            <DropdownMenuItem onClick={() => onEditTeam(team)}>
              <FormattedMessage {...teamsPageViewMessages.editTeam} />
            </DropdownMenuItem>
          ) : null}
          <DropdownMenuItem render={<OrgNavLink href={teamHref} />}>
            <FormattedMessage {...teamsPageViewMessages.manageMembers} />
          </DropdownMenuItem>
        </DropdownMenuGroup>
        {canManageTeams ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuItem
                variant="destructive"
                onClick={() => onDeleteTeam(team)}
                disabled={isDeletingTeam}
              >
                <FormattedMessage {...teamsPageViewMessages.deleteTeamMenu} />
              </DropdownMenuItem>
            </DropdownMenuGroup>
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function TeamsPageView({
  organizationSlug,
  teams,
  canManageTeams,
  isLoading,
  error,
  isCreateOpen,
  isCreating,
  editingTeam,
  isUpdatingTeam,
  deletingTeam,
  isDeletingTeam,
  onCreateOpenChange,
  onCreateTeam,
  onEditingTeamChange,
  onUpdateTeam,
  onDeletingTeamChange,
  onDeleteTeam,
  renderTeamLink = defaultRenderTeamLink,
}: {
  organizationSlug: string;
  teams: TeamSummaryRow[];
  canManageTeams: boolean;
  isLoading: boolean;
  error?: unknown;
  isCreateOpen: boolean;
  isCreating: boolean;
  editingTeam: TeamSummaryRow | null;
  isUpdatingTeam: boolean;
  deletingTeam: TeamSummaryRow | null;
  isDeletingTeam: boolean;
  onCreateOpenChange: (open: boolean) => void;
  onCreateTeam: (values: { name: string; slug: string }) => void;
  onEditingTeamChange: (team: TeamSummaryRow | null) => void;
  onUpdateTeam: (values: { name: string; slug: string }) => void;
  onDeletingTeamChange: (team: TeamSummaryRow | null) => void;
  onDeleteTeam: () => void;
  renderTeamLink?: TeamsLinkRenderer;
}) {
  const intl = useIntl();
  const pageState = resolveTeamsListPageState({ teams, canManageTeams });

  return (
    <WorkspacePageShell data-testid="page-teams">
      <WorkspacePeopleNav organizationSlug={organizationSlug} />

      <PageHeader
        title={intl.formatMessage(teamsPageViewMessages.pageTitle)}
        actions={
          pageState.canCreateTeam ? (
            <Button
              type="button"
              onClick={() => onCreateOpenChange(true)}
              className="w-full sm:w-fit"
              disabled={isCreating}
            >
              <PlusIcon />
              <FormattedMessage {...teamsPageViewMessages.createTeam} />
            </Button>
          ) : null
        }
      />

      <section
        aria-label={intl.formatMessage(teamsPageViewMessages.sectionLabel)}
        className="min-w-0"
      >
        {isLoading ? (
          <TypographyP className="py-8" size="small" tone="subtle">
            <FormattedMessage {...teamsPageViewMessages.loading} />
          </TypographyP>
        ) : error ? (
          <div className="py-8">
            <TypographyP className="text-destructive" size="small" weight="medium">
              <FormattedMessage {...teamsPageViewMessages.loadFailed} />
            </TypographyP>
            <TypographyP className="mt-1" size="xsmall" tone="subtle">
              {error instanceof Error
                ? error.message
                : intl.formatMessage(teamsPageViewMessages.loadFailedFallback)}
            </TypographyP>
          </div>
        ) : pageState.teams.length === 0 ? (
          <div className="py-10">
            <TypographyP size="small" weight="medium" tone="content">
              <FormattedMessage {...teamsPageViewMessages.emptyTitle} />
            </TypographyP>
            <TypographyP className="mt-2 max-w-xl leading-6" size="small" tone="subtle">
              <FormattedMessage
                {...teamsPageViewMessages.emptyDescription}
                values={{
                  members: (chunks) => (
                    <OrgNavLink
                      href={`/org/${organizationSlug}/members`}
                      className="font-medium text-subtle-foreground underline-offset-4 hover:text-foreground hover:underline"
                    >
                      {chunks}
                    </OrgNavLink>
                  ),
                }}
              />
            </TypographyP>
          </div>
        ) : (
          <div role="table" className="min-w-0">
            <TeamsTableHeader showActions />
            {pageState.teams.map((team) => (
              <div
                key={team.id}
                role="row"
                className={cn(
                  "group/row grid gap-4 border-t border-border px-1 py-3 transition-colors hover:bg-muted/40 md:items-center",
                  teamsTableColumns,
                )}
              >
                <div role="cell" className="min-w-0">
                  <div className="flex min-w-0 items-start gap-3">
                    <TeamAvatar team={team} />
                    <div className="min-w-0 flex-1">
                      {renderTeamLink({
                        href: `/org/${organizationSlug}/teams/${team.id}`,
                        className:
                          "block min-w-0 rounded-md transition-colors hover:text-foreground",
                        children: (
                          <>
                            <div className="flex min-w-0 items-center gap-2">
                              <TypographyP
                                lineClamp={1}
                                size="small"
                                weight="medium"
                                tone="content"
                              >
                                {team.name}
                              </TypographyP>
                              {team.isVendor ? (
                                <Badge variant="outline">
                                  <FormattedMessage {...teamsPageViewMessages.vendorTeam} />
                                </Badge>
                              ) : null}
                            </div>
                            <TypographyP
                              className="mt-0.5 md:hidden"
                              lineClamp={1}
                              size="small"
                              tone="subtle"
                            >
                              {team.slug}
                            </TypographyP>
                          </>
                        ),
                      })}
                    </div>
                  </div>
                </div>

                <div role="cell" className="hidden min-w-0 md:block">
                  <TypographyP className="font-mono" lineClamp={1} size="xsmall" tone="subtle">
                    {team.slug}
                  </TypographyP>
                </div>

                <div role="cell" className="min-w-0">
                  <div className="flex items-center justify-between gap-3 md:block">
                    <span className="text-xs font-medium tracking-[0.08em] text-muted-foreground uppercase md:hidden">
                      <FormattedMessage {...teamsPageViewMessages.columnYourRole} />
                    </span>
                    {team.currentUserRole ? (
                      <Badge
                        variant="outline"
                        className="w-fit rounded-full border-border bg-muted px-2.5 py-0.5 text-xs font-medium text-subtle-foreground"
                      >
                        {getTeamRoleLabel(team.currentUserRole, intl)}
                      </Badge>
                    ) : (
                      <span className="text-sm text-muted-foreground">
                        <FormattedMessage {...teamsPageViewMessages.noRole} />
                      </span>
                    )}
                  </div>
                </div>

                <div role="cell" className="flex items-center justify-between gap-3 md:justify-end">
                  <span className="text-xs font-medium tracking-[0.08em] text-muted-foreground uppercase md:hidden">
                    <FormattedMessage {...teamsPageViewMessages.columnMembers} />
                  </span>
                  <span
                    className={cn(
                      "tabular-nums text-sm text-subtle-foreground",
                      "md:text-right md:text-muted-foreground",
                    )}
                  >
                    {team.memberCount}
                  </span>
                </div>

                <div role="cell" className="flex items-center justify-end">
                  <TeamRowActions
                    team={team}
                    organizationSlug={organizationSlug}
                    canManageTeams={pageState.canManageTeams}
                    isDeletingTeam={isDeletingTeam}
                    onEditTeam={onEditingTeamChange}
                    onDeleteTeam={onDeletingTeamChange}
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <TeamDialog
        open={isCreateOpen}
        mode="create"
        title={intl.formatMessage(teamsPageViewMessages.createTeamTitle)}
        description={intl.formatMessage(teamsPageViewMessages.createTeamDescription)}
        initialValues={createEmptyTeamForm()}
        isSaving={isCreating}
        onOpenChange={onCreateOpenChange}
        onSubmit={onCreateTeam}
      />

      <TeamDialog
        open={editingTeam !== null}
        mode="edit"
        title={intl.formatMessage(teamsPageViewMessages.editTeamTitle)}
        description={intl.formatMessage(teamsPageViewMessages.editTeamDescription)}
        initialValues={editingTeam ? createTeamFormFromSummary(editingTeam) : createEmptyTeamForm()}
        isSaving={isUpdatingTeam}
        onOpenChange={(open) => !open && onEditingTeamChange(null)}
        onSubmit={onUpdateTeam}
      />

      <Dialog
        open={deletingTeam !== null}
        onOpenChange={(open) => !open && onDeletingTeamChange(null)}
      >
        <DialogContent className="border-border bg-background text-foreground sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              <FormattedMessage {...teamsPageViewMessages.deleteTeamTitle} />
            </DialogTitle>
            <DialogDescription>
              {deletingTeam
                ? intl.formatMessage(
                    deletingTeam.isVendor
                      ? teamsPageViewMessages.deleteVendorTeamDescription
                      : teamsPageViewMessages.deleteTeamDescription,
                    {
                      teamName: deletingTeam.name,
                    },
                  )
                : ""}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onDeletingTeamChange(null)}>
              <FormattedMessage {...teamsPageViewMessages.cancel} />
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={!deletingTeam || isDeletingTeam}
              onClick={onDeleteTeam}
            >
              <TrashIcon />
              <FormattedMessage {...teamsPageViewMessages.deleteTeamConfirm} />
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </WorkspacePageShell>
  );
}
