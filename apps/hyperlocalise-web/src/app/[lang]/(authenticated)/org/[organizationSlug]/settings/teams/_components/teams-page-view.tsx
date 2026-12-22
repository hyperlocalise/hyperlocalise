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
import { DotsThreeIcon, PlusIcon, TrashIcon } from "@phosphor-icons/react";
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
import { Row } from "@/components/ui/layout/row";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { Box } from "@/components/ui/layout/box";
import { Column } from "@/components/ui/layout/column";
import { Text } from "@/components/ui/typography";
import { cn } from "@/lib/primitives/cn";
import { identityInitials, identityTintClass } from "@/lib/primitives/identity-visuals";

import { WorkspacePeopleNav } from "../../../_components/workspace-people-nav";
import { PageHeader, WorkspacePageShell } from "../../../_components/workspace-resource-shared";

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

const teamsTableColumns = "md:grid-cols-[minmax(0,260px)_200px_130px_minmax(0,1fr)_28px]";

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
        "flex size-7 shrink-0 items-center justify-center rounded-xl text-2xs leading-[14px] font-semibold",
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
        "hidden gap-3 px-2 py-2.5 text-xs text-muted-foreground md:grid",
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
      <div role="columnheader">
        <FormattedMessage {...teamsPageViewMessages.columnMembers} />
      </div>
      {showActions ? (
        <div role="columnheader" className="text-end">
          <VisuallyHidden>
            <FormattedMessage {...teamsPageViewMessages.columnActions} />
          </VisuallyHidden>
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
  const teamHref = `/org/${organizationSlug}/settings/teams/${team.id}`;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            type="button"
            variant="quiet"
            size="icon-sm"
            className="hover:bg-accent"
            aria-label={intl.formatMessage(teamsPageViewMessages.actionsForTeam, {
              teamName: team.name,
            })}
            disabled={isDeletingTeam}
          />
        }
      >
        <DotsThreeIcon className="size-4" weight="bold" />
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
              width="full-on-mobile"
              disabled={isCreating}
            >
              <PlusIcon />
              <FormattedMessage {...teamsPageViewMessages.createTeam} />
            </Button>
          ) : null
        }
      />

      <Box
        tagName="section"
        aria-label={intl.formatMessage(teamsPageViewMessages.sectionLabel)}
        minWidth="0"
      >
        {isLoading ? (
          <Text className="py-8" size="small" tone="subtle">
            <FormattedMessage {...teamsPageViewMessages.loading} />
          </Text>
        ) : error ? (
          <Box paddingY="4u">
            <Text tone="critical" size="small" weight="medium">
              <FormattedMessage {...teamsPageViewMessages.loadFailed} />
            </Text>
            <Text className="mt-1" size="xsmall" tone="subtle">
              {error instanceof Error
                ? error.message
                : intl.formatMessage(teamsPageViewMessages.loadFailedFallback)}
            </Text>
          </Box>
        ) : pageState.teams.length === 0 ? (
          <div className="py-10">
            <Text size="small" weight="medium" tone="content">
              <FormattedMessage {...teamsPageViewMessages.emptyTitle} />
            </Text>
            <Text className="mt-2 max-w-xl leading-6" size="small" tone="subtle">
              <FormattedMessage
                {...teamsPageViewMessages.emptyDescription}
                values={{
                  members: (chunks) => (
                    <OrgNavLink
                      href={`/org/${organizationSlug}/settings/members`}
                      className="font-medium text-subtle-foreground underline-offset-4 hover:text-foreground hover:underline"
                    >
                      {chunks}
                    </OrgNavLink>
                  ),
                }}
              />
            </Text>
          </div>
        ) : (
          <Box role="table" minWidth="0" border="top">
            <TeamsTableHeader showActions />
            {pageState.teams.map((team) => (
              <div
                key={team.id}
                role="row"
                className={cn(
                  "group/row grid gap-3 border-t border-border px-2 py-4 transition-colors hover:bg-muted/40 md:items-center",
                  teamsTableColumns,
                )}
              >
                <Box role="cell" minWidth="0">
                  <Row spacing="1.5u" alignY="center">
                    <TeamAvatar team={team} />
                    <Column alignY="center">
                      {renderTeamLink({
                        href: `/org/${organizationSlug}/settings/teams/${team.id}`,
                        className:
                          "block min-w-0 rounded-md transition-colors hover:text-foreground",
                        children: (
                          <>
                            <Row spacing="1u" alignY="center" width="auto" minWidth="0">
                              <Text lineClamp={1} size="small" weight="medium" tone="content">
                                {team.name}
                              </Text>
                              {team.isVendor ? (
                                <Badge variant="outline">
                                  <FormattedMessage {...teamsPageViewMessages.vendorTeam} />
                                </Badge>
                              ) : null}
                            </Row>
                            <p className="mt-0.5 truncate text-sm text-muted-foreground md:hidden">
                              {team.slug}
                            </p>
                          </>
                        ),
                      })}
                    </Column>
                  </Row>
                </Box>

                <div role="cell" className="hidden min-w-0 md:block">
                  <Text lineClamp={1} size="small" tone="subtle">
                    {team.slug}
                  </Text>
                </div>

                <Box role="cell" minWidth="0">
                  <div className="flex items-center justify-between gap-3 md:block">
                    <span className="text-xs text-muted-foreground md:hidden">
                      <FormattedMessage {...teamsPageViewMessages.columnYourRole} />
                    </span>
                    <Text tagName="span" size="small" tone="content">
                      {team.currentUserRole ? (
                        getTeamRoleLabel(team.currentUserRole, intl)
                      ) : (
                        <FormattedMessage {...teamsPageViewMessages.noRole} />
                      )}
                    </Text>
                  </div>
                </Box>

                <div
                  role="cell"
                  className="flex items-center justify-between gap-3 md:justify-start"
                >
                  <span className="text-xs text-muted-foreground md:hidden">
                    <FormattedMessage {...teamsPageViewMessages.columnMembers} />
                  </span>
                  <span className="text-sm leading-[18px] text-foreground tabular-nums">
                    {team.memberCount}
                  </span>
                </div>

                <Row role="cell" spacing="0" alignX="end" alignY="center" width="auto">
                  <TeamRowActions
                    team={team}
                    organizationSlug={organizationSlug}
                    canManageTeams={pageState.canManageTeams}
                    isDeletingTeam={isDeletingTeam}
                    onEditTeam={onEditingTeamChange}
                    onDeleteTeam={onDeletingTeamChange}
                  />
                </Row>
              </div>
            ))}
          </Box>
        )}
      </Box>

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
        <DialogContent>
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
