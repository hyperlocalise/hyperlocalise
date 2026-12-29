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
import { matchesWords, wordsMatcher } from "@/components/ui/search-match-ranges";
import { SearchMatchProvider } from "@/components/ui/search-match";
import { NothingFound } from "@/components/ui/nothing-found";
import { ListToolbar } from "@/components/ui/list-toolbar";
import { useState } from "react";
import { NoValue } from "@/components/ui/no-value";
import { DeleteDialog } from "@/components/ui/delete-dialog";
import type { ComponentProps, ReactElement, ReactNode } from "react";
import { PencilSimpleIcon, PlusIcon, TrashIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { ListTable, type GroupedTableColumn } from "@/components/ui/grouped-table";
import { RowMenuButton, RowMenuLinkItems } from "@/components/ui/row-menu";
import { RowName } from "@/components/ui/row-name";
import { MembersIcon, TeamsIcon } from "@/components/ui/app-icons";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { DoneMarkState } from "@/components/ui/done-mark";
import { DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { Row } from "@/components/ui/layout/row";
import { Box } from "@/components/ui/layout/box";
import { TableColumnsMenu } from "@/components/ui/table-columns-menu";
import { useTableLayout } from "@/components/ui/use-table-layout";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { EmptyScene } from "@/components/ui/empty-scene";
import { Text } from "@/components/ui/typography";
import { cn } from "@/lib/primitives/cn";
import { identityInitials, identityTintClass } from "@/lib/primitives/identity-visuals";

import { PageShell } from "@/components/ui/page-shell";

import { TeamDialog } from "./team-dialog";
import type { TeamSummaryRow } from "./teams";
import { createEmptyTeamForm, createTeamFormFromSummary } from "./team-form";
import { getTeamRoleLabel, resolveTeamsListPageState } from "./teams";
import { teamsPageViewMessages } from "./teams-page-view.messages";

type RenderTeamLink = (teamId: string, props: ComponentProps<"a">) => ReactElement;

function TeamAvatar({ team }: { team: TeamSummaryRow }) {
  return (
    <div
      aria-hidden
      className={cn(
        "flex size-6 shrink-0 items-center justify-center rounded-lg text-2xs leading-[14px] font-semibold",
        identityTintClass(team.id),
      )}
    >
      {identityInitials(team.name).slice(0, 1)}
    </div>
  );
}

/** The columns of the teams of a workspace. */
function useTeamsColumns({
  done,
  removedMarkAt,
  renderTeamLink,
}: {
  done?: DoneMarkState;
  removedMarkAt?: (teamId: string) => ReactNode;
  renderTeamLink: RenderTeamLink;
}): GroupedTableColumn<TeamSummaryRow>[] {
  const intl = useIntl();
  return [
    {
      id: "name",
      label: intl.formatMessage(teamsPageViewMessages.columnTeam),
      primary: true,
      loadingShape: "identity",
      sortValue: (team) => team.name,
      cell: (team) => (
        <RowName
          leading={<TeamAvatar team={team} />}
          name={renderTeamLink(team.id, { children: team.name })}
          fullName={team.name}
          mark={
            <Row spacing="1u" alignY="center" constrainChildren={false}>
              {team.isVendor ? (
                <Badge variant="outline">
                  <FormattedMessage {...teamsPageViewMessages.vendorTeam} />
                </Badge>
              ) : null}
              {removedMarkAt?.(team.id) ?? done?.markAt(team.id)}
            </Row>
          }
        />
      ),
    },
    {
      id: "slug",
      label: intl.formatMessage(teamsPageViewMessages.columnSlug),
      width: "wide",
      sortValue: (team) => team.slug,
      cell: (team) => team.slug,
    },
    {
      id: "role",
      label: intl.formatMessage(teamsPageViewMessages.columnYourRole),
      width: "compact",
      sortValue: (team) => team.currentUserRole && getTeamRoleLabel(team.currentUserRole, intl),
      cell: (team) =>
        team.currentUserRole ? (
          getTeamRoleLabel(team.currentUserRole, intl)
        ) : (
          <NoValue label={intl.formatMessage(teamsPageViewMessages.noRole)} />
        ),
    },
    {
      id: "members",
      label: intl.formatMessage(teamsPageViewMessages.columnMembers),
      numeric: true,
      width: "narrow",
      sortValue: (team) => team.memberCount,
      cell: (team) => intl.formatNumber(team.memberCount),
    },
    {
      id: "actions",
      label: intl.formatMessage(teamsPageViewMessages.columnActions),
      hideLabel: true,
      actions: true,
      width: "icon",
      align: "end",
      cell: () => <RowMenuButton />,
    },
  ];
}

function TeamMenuItems({
  team,
  renderTeamLink,
  canManageTeams,
  onEditTeam,
  onDeleteTeam,
}: {
  team: TeamSummaryRow;
  renderTeamLink: RenderTeamLink;
  canManageTeams: boolean;
  onEditTeam: (team: TeamSummaryRow) => void;
  onDeleteTeam: (team: TeamSummaryRow) => void;
}) {
  return (
    <>
      <RowMenuLinkItems link={renderTeamLink(team.id, {})} icon={<TeamsIcon />}>
        <FormattedMessage {...teamsPageViewMessages.openTeam} />
      </RowMenuLinkItems>
      <DropdownMenuSeparator />
      {canManageTeams ? (
        <DropdownMenuItem onClick={() => onEditTeam(team)}>
          <PencilSimpleIcon />
          <FormattedMessage {...teamsPageViewMessages.editTeam} />
        </DropdownMenuItem>
      ) : null}
      <DropdownMenuItem render={renderTeamLink(team.id, {})}>
        <MembersIcon />
        <FormattedMessage {...teamsPageViewMessages.manageMembers} />
      </DropdownMenuItem>
      {canManageTeams ? (
        <>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onClick={() => onDeleteTeam(team)}>
            <TrashIcon />
            <FormattedMessage {...teamsPageViewMessages.deleteTeamMenu} />
          </DropdownMenuItem>
        </>
      ) : null}
    </>
  );
}

export function TeamsPageView({
  navigation,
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
  deleteFailure,
  onCreateOpenChange,
  onCreateTeam,
  onEditingTeamChange,
  onUpdateTeam,
  onDeletingTeamChange,
  onDeleteTeam,
  renderTeamLink,
  renderMembersLink,
}: {
  /** The switch between Teams and Members. */
  navigation?: ReactNode;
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
  /** Why the team was not deleted. */
  deleteFailure?: ReactNode;
  onCreateOpenChange: (open: boolean) => void;
  onCreateTeam: (values: { name: string; slug: string }) => void;
  onEditingTeamChange: (team: TeamSummaryRow | null) => void;
  onUpdateTeam: (values: { name: string; slug: string }) => void;
  onDeletingTeamChange: (team: TeamSummaryRow | null) => void;
  onDeleteTeam: () => void;
  renderTeamLink: RenderTeamLink;
  /** Opens the people of the workspace. */
  renderMembersLink: (props: ComponentProps<"a">) => ReactElement;
}) {
  const intl = useIntl();
  const pageState = resolveTeamsListPageState({ teams, canManageTeams });
  const [search, setSearch] = useState("");
  const shownTeams = pageState.teams.filter((team) => matchesWords(search, [team.name, team.slug]));
  const table = useTableLayout("teams");
  const columns = useTeamsColumns({ done, removedMarkAt, renderTeamLink });

  return (
    <PageShell data-testid="page-teams">
      {navigation}

      <ListToolbar
        title={intl.formatMessage(teamsPageViewMessages.pageTitle)}
        search={
          pageState.teams.length > 0
            ? {
                value: search,
                onChange: setSearch,
                placeholder: intl.formatMessage(teamsPageViewMessages.searchPlaceholder),
              }
            : undefined
        }
        controls={
          pageState.teams.length > 0 ? <TableColumnsMenu columns={columns} table={table} /> : null
        }
        actions={
          pageState.canCreateTeam ? (
            <Button
              type="button"
              size="sm"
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
        {error ? (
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
        ) : !isLoading && pageState.teams.length === 0 ? (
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
                    members: (chunks) =>
                      renderMembersLink({
                        children: chunks,
                        className:
                          "font-medium text-subtle-foreground underline-offset-4 hover:text-foreground hover:underline",
                      }),
                  }}
                />
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : !isLoading && shownTeams.length === 0 ? (
          <NothingFound things="teams" query={search} onClearSearch={() => setSearch("")} />
        ) : (
          <SearchMatchProvider matcher={wordsMatcher(search)}>
            <ListTable
              ariaLabel={intl.formatMessage(teamsPageViewMessages.sectionLabel)}
              columns={columns}
              table={table}
              isLoading={isLoading}
              rows={shownTeams}
              things="teams"
              resetKey={search}
              getRowId={(team) => team.id}
              rowMenu={(team) => ({
                label: intl.formatMessage(teamsPageViewMessages.actionsForTeam, {
                  teamName: team.name,
                }),
                disabled: isDeletingTeam,
                items: removedMarkAt?.(team.id) ? null : (
                  <TeamMenuItems
                    team={team}
                    renderTeamLink={renderTeamLink}
                    canManageTeams={pageState.canManageTeams}
                    onEditTeam={onEditingTeamChange}
                    onDeleteTeam={onDeletingTeamChange}
                  />
                ),
              })}
            />
          </SearchMatchProvider>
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

      <DeleteDialog
        open={deletingTeam !== null}
        onOpenChange={(open) => !open && onDeletingTeamChange(null)}
        title={
          <FormattedMessage
            {...teamsPageViewMessages.deleteTeamTitle}
            values={{ teamName: deletingTeam?.name }}
          />
        }
        description={
          <FormattedMessage
            {...(deletingTeam?.isVendor
              ? teamsPageViewMessages.deleteVendorTeamDescription
              : teamsPageViewMessages.deleteTeamDescription)}
          />
        }
        confirmLabel={<FormattedMessage {...teamsPageViewMessages.deleteTeamConfirm} />}
        pending={isDeletingTeam}
        failure={deleteFailure}
        onConfirm={onDeleteTeam}
      />
    </PageShell>
  );
}
