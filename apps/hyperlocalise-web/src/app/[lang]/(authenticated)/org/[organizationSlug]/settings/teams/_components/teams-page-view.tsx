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
import type { DoneMarkState } from "@/components/ui/done-mark";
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
import { Box } from "@/components/ui/layout/box";
import { Column } from "@/components/ui/layout/column";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  TableRowHeader,
} from "@/components/ui/table";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { EmptyScene } from "@/components/ui/empty-scene";
import { Text } from "@/components/ui/typography";
import { cn } from "@/lib/primitives/cn";
import { identityInitials, identityTintClass } from "@/lib/primitives/identity-visuals";

import { WorkspacePeopleNav } from "../../../_components/workspace-people-nav";
import { PageHeader } from "@/components/ui/page-header";
import { PageShell } from "@/components/ui/page-shell";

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

function TeamsTableHeader() {
  return (
    <TableHeader>
      <TableRow>
        <TableHead width="third">
          <FormattedMessage {...teamsPageViewMessages.columnTeam} />
        </TableHead>
        <TableHead>
          <FormattedMessage {...teamsPageViewMessages.columnSlug} />
        </TableHead>
        <TableHead width="compact">
          <FormattedMessage {...teamsPageViewMessages.columnYourRole} />
        </TableHead>
        <TableHead width="narrow" numeric>
          <FormattedMessage {...teamsPageViewMessages.columnMembers} />
        </TableHead>
        <TableHead width="icon" align="end" hideLabel>
          <FormattedMessage {...teamsPageViewMessages.columnActions} />
        </TableHead>
      </TableRow>
    </TableHeader>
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
            aria-label={intl.formatMessage(teamsPageViewMessages.actionsForTeam, {
              teamName: team.name,
            })}
            disabled={isDeletingTeam}
          />
        }
      >
        <DotsThreeIcon className="size-4" weight="bold" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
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
  done,
  removedMarkAt,
  canManageTeams,
  isLoading,
  error,
  isCreateOpen,
  isCreating,
  editingTeam,
  isUpdatingTeam,
  teamFailure,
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
  /** What just worked, by team id. */
  done?: DoneMarkState;
  /** The `markAt` of `useRemovedRow`, by team id. */
  removedMarkAt?: (teamId: string) => ReactNode;
  canManageTeams: boolean;
  isLoading: boolean;
  error?: unknown;
  isCreateOpen: boolean;
  isCreating: boolean;
  editingTeam: TeamSummaryRow | null;
  isUpdatingTeam: boolean;
  /** Why the last save of the team dialog didn't work. */
  teamFailure?: ReactNode;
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
    <PageShell data-testid="page-teams">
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
          <Box paddingY="4u">
            <Text size="small" tone="subtle">
              <FormattedMessage {...teamsPageViewMessages.loading} />
            </Text>
          </Box>
        ) : error ? (
          <Box display="flex" flexDirection="column" spacing="0.5u" paddingY="4u">
            <Text tone="critical" size="small" weight="medium">
              <FormattedMessage {...teamsPageViewMessages.loadFailed} />
            </Text>
            <Text size="xsmall" tone="subtle">
              {error instanceof Error
                ? error.message
                : intl.formatMessage(teamsPageViewMessages.loadFailedFallback)}
            </Text>
          </Box>
        ) : pageState.teams.length === 0 ? (
          <Empty frame="dashed">
            <EmptyHeader>
              <EmptyScene scene="languages" />
              <EmptyTitle>
                <FormattedMessage {...teamsPageViewMessages.emptyTitle} />
              </EmptyTitle>
              <EmptyDescription>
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
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <Table layout="fixed" rowHover stackBelow="medium">
            <TeamsTableHeader />
            <TableBody>
              {pageState.teams.map((team) => (
                <TableRow key={team.id}>
                  <TableRowHeader>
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
                                {removedMarkAt?.(team.id) ?? done?.markAt(team.id)}
                              </Row>
                              <Box paddingTop="0.25u" hideAbove="medium">
                                <Text tagName="p" size="small" tone="subtle" lineClamp={1}>
                                  {team.slug}
                                </Text>
                              </Box>
                            </>
                          ),
                        })}
                      </Column>
                    </Row>
                  </TableRowHeader>

                  <TableCell hideBelow="medium">
                    <Text lineClamp={1} size="small" tone="subtle">
                      {team.slug}
                    </Text>
                  </TableCell>

                  <TableCell label={<FormattedMessage {...teamsPageViewMessages.columnYourRole} />}>
                    <Text tagName="span" size="small" tone="content">
                      {team.currentUserRole ? (
                        getTeamRoleLabel(team.currentUserRole, intl)
                      ) : (
                        <FormattedMessage {...teamsPageViewMessages.noRole} />
                      )}
                    </Text>
                  </TableCell>

                  <TableCell
                    label={<FormattedMessage {...teamsPageViewMessages.columnMembers} />}
                    numeric
                  >
                    {team.memberCount}
                  </TableCell>

                  <TableCell align="end">
                    {removedMarkAt?.(team.id) ? null : (
                      <TeamRowActions
                        team={team}
                        organizationSlug={organizationSlug}
                        canManageTeams={pageState.canManageTeams}
                        isDeletingTeam={isDeletingTeam}
                        onEditTeam={onEditingTeamChange}
                        onDeleteTeam={onDeletingTeamChange}
                      />
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Box>

      <TeamDialog
        open={isCreateOpen}
        mode="create"
        title={intl.formatMessage(teamsPageViewMessages.createTeamTitle)}
        description={intl.formatMessage(teamsPageViewMessages.createTeamDescription)}
        initialValues={createEmptyTeamForm()}
        isSaving={isCreating}
        failure={teamFailure}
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
        failure={teamFailure}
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
    </PageShell>
  );
}
