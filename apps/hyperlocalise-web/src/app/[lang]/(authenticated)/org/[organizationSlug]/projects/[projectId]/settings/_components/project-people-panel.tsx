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
"use client";

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  TableRowHeader,
} from "@/components/ui/table";
import { LoadError } from "@/components/ui/load-error";
import { DeleteDialog } from "@/components/ui/delete-dialog";
import { FailureNotice, useFailureNotice } from "@/components/ui/failure-notice";
import { useOptionalAppShellSession } from "@/components/app-shell/store/app-shell-session-context";
import { useMemo, useState, type ReactNode } from "react";
import {
  EyeIcon,
  ArrowCounterClockwiseIcon,
  PencilSimpleIcon,
  PlusIcon,
  TrashIcon,
  UserMinusIcon,
  UsersThreeIcon,
  type Icon,
} from "@phosphor-icons/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { FormattedMessage, useIntl, type IntlShape } from "react-intl";

import { useRemovedRow } from "@/hooks/use-removed-row";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { FormDialog } from "@/components/ui/form-dialog";
import { LocalesMenu } from "@/components/locale-menu/locales-menu";
import { WORKSPACE_ROLE_ICONS } from "@/components/role-icons/role-icons";
import { MembersIcon, TeamsIcon } from "@/components/ui/app-icons";
import { OptionRow, OptionSelect } from "@/components/ui/option-row";
import { PersonAvatar } from "@/components/ui/person-avatar";
import { PickList, PickRow } from "@/components/ui/pick-row";
import { PropertyMenu } from "@/components/ui/property-menu";
import { Box } from "@/components/ui/layout/box";
import { Rows } from "@/components/ui/layout/rows";
import { Text } from "@/components/ui/typography";
import { Spinner } from "@/components/ui/spinner";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import type {
  ProjectAccessPerson,
  ProjectGrant,
  ProjectGrantList,
  ProjectGrantRole,
} from "@/lib/go-svc/go-svc-project-grant-api";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-request";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { identityInitials } from "@/lib/primitives/identity-visuals";
import { List, ListItem } from "@/components/ui/list";
import { Row } from "@/components/ui/layout/row";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { Language } from "@/components/ui/language";

import {
  ProjectAccessLanguages,
  ProjectAccessPathList,
} from "../../../../_components/project-access-path";

import { projectPeoplePanelMessages as messages } from "./project-people-panel.messages";
import { ProjectSettingsSectionHeading } from "./project-settings-section-heading";

const GRANT_ROLES: ProjectGrantRole[] = ["viewer", "translator", "reviewer", "manager"];

const ROLE_LABELS = {
  viewer: messages.roleViewer,
  translator: messages.roleTranslator,
  reviewer: messages.roleReviewer,
  manager: messages.roleManager,
} as const satisfies Record<ProjectGrantRole, typeof messages.roleViewer>;

const ROLE_DESCRIPTIONS = {
  viewer: messages.roleViewerDescription,
  translator: messages.roleTranslatorDescription,
  reviewer: messages.roleReviewerDescription,
  manager: messages.roleManagerDescription,
} as const satisfies Record<ProjectGrantRole, typeof messages.roleViewer>;

const ROLE_ICONS = {
  viewer: EyeIcon,
  translator: WORKSPACE_ROLE_ICONS.translator,
  reviewer: WORKSPACE_ROLE_ICONS.reviewer,
  manager: WORKSPACE_ROLE_ICONS.localization_manager,
} as const satisfies Record<ProjectGrantRole, Icon>;

/** Where "Saved" shows after the owning team's languages changed; grants use their own ID. */
const OWNING_TEAM = "owning-team";
const NO_GRANTS: ProjectGrant[] = [];
const grantKey = (grant: ProjectGrant) => grant.id;

type PrincipalKind = "team" | "user";

type GrantFormInput = {
  principalKind: PrincipalKind;
  principalId: string;
  role: ProjectGrantRole;
  locales: string[];
};

export function projectGrantsQueryKey(organizationSlug: string, projectId: string) {
  return ["project-access-grants", organizationSlug, projectId] as const;
}

export function projectAccessPeopleQueryKey(organizationSlug: string, projectId: string) {
  return ["project-access-people", organizationSlug, projectId] as const;
}

function accessPersonName(person: ProjectAccessPerson): string {
  const fullName = [person.firstName, person.lastName]
    .filter((part): part is string => Boolean(part?.trim()))
    .join(" ");
  return fullName || person.email;
}

export function grantPrincipalName(grant: ProjectGrant): string {
  if (grant.principal.kind === "team") {
    return grant.principal.teamName;
  }
  const fullName = [grant.principal.firstName, grant.principal.lastName]
    .filter((part): part is string => Boolean(part?.trim()))
    .join(" ");
  return fullName || grant.principal.email;
}

function isForbiddenOrMissing(error: unknown) {
  const cause = error instanceof Error ? error.cause : null;
  return cause instanceof GoSvcClientError && (cause.status === 403 || cause.status === 404);
}

export function ProjectPeoplePanel({
  organizationSlug,
  projectId,
}: {
  organizationSlug: string;
  projectId: string;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const { client, loading } = useGoSvcClient();
  const [dialogGrant, setDialogGrant] = useState<ProjectGrant | "new" | null>(null);
  const [removingOwnGrant, setRemovingOwnGrant] = useState<ProjectGrant | null>(null);
  const [isEditingOwningTeamLocales, setIsEditingOwningTeamLocales] = useState(false);
  const queryKey = projectGrantsQueryKey(organizationSlug, projectId);
  const accessPeopleQueryKey = projectAccessPeopleQueryKey(organizationSlug, projectId);

  const grantsQuery = useQuery({
    queryKey,
    enabled: !loading,
    retry: (count, error) => !isForbiddenOrMissing(error) && count < 2,
    queryFn: async (): Promise<ProjectGrantList> => {
      try {
        return await client.projectGrant.list(organizationSlug, projectId);
      } catch (error) {
        throw new Error(goSvcErrorMessage(error, intl.formatMessage(messages.loadFailed)), {
          cause: error,
        });
      }
    },
  });

  // Everyone who can see the project: read once the caller is known to manage sharing.
  const accessPeopleQuery = useQuery({
    queryKey: accessPeopleQueryKey,
    enabled: !loading && grantsQuery.isSuccess,
    queryFn: async () => {
      try {
        return (await client.projectGrant.accessPeople(organizationSlug, projectId)).people;
      } catch (error) {
        throw new Error(
          goSvcErrorMessage(error, intl.formatMessage(messages.accessPeopleLoadFailed)),
          { cause: error },
        );
      }
    },
  });

  const teamsQuery = useQuery({
    queryKey: ["workspace-teams", organizationSlug, "project-people"],
    enabled: !loading && dialogGrant === "new",
    queryFn: async () => (await client.team.list(organizationSlug)).teams,
  });

  const directoryQuery = useQuery({
    queryKey: ["team-member-directory", organizationSlug, "project-people"],
    enabled: !loading && dialogGrant === "new",
    queryFn: async () => (await client.team.memberDirectory(organizationSlug)).members,
  });

  async function invalidateAccess() {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey }),
      queryClient.invalidateQueries({ queryKey: accessPeopleQueryKey }),
      // Members settings counts each person's projects from the same grants
      // (`members-page-content.tsx`).
      queryClient.invalidateQueries({
        queryKey: ["workspace-members", organizationSlug, "project-access"],
      }),
    ]);
  }

  const done = useDoneMark();
  const accessFailure = useFailureNotice();
  const ownEmail = useOptionalAppShellSession()?.currentUser.email;
  const removedGrant = useRemovedRow(grantsQuery.data?.grants ?? NO_GRANTS, grantKey);
  const saveFailure = useFailureNotice();
  const saveOwningTeamLocales = useMutation({
    onMutate: saveFailure.clear,
    mutationFn: (locales: string[]) =>
      client.projectGrant.updateOwningTeamLocales(organizationSlug, projectId, locales),
    onSuccess: async () => {
      setIsEditingOwningTeamLocales(false);
      await invalidateAccess();
      done.show(intl.formatMessage(doneMarkMessages.saved), OWNING_TEAM);
    },
    onError: (error) => {
      const title = intl.formatMessage(messages.owningTeamLanguagesSaveFailed);
      saveFailure.show(title, goSvcErrorMessage(error, title));
    },
  });

  const saveGrant = useMutation({
    onMutate: saveFailure.clear,
    mutationFn: async (input: GrantFormInput & { grantId?: string }) => {
      if (input.grantId) {
        return client.projectGrant.update(organizationSlug, projectId, input.grantId, {
          role: input.role,
          locales: input.locales,
        });
      }
      return client.projectGrant.create(
        organizationSlug,
        projectId,
        input.principalKind === "team"
          ? { teamId: input.principalId, role: input.role, locales: input.locales }
          : { workosUserId: input.principalId, role: input.role, locales: input.locales },
      );
    },
    onSuccess: async (saved, input) => {
      setDialogGrant(null);
      await invalidateAccess();
      done.show(
        intl.formatMessage(input.grantId ? doneMarkMessages.saved : doneMarkMessages.added),
        saved.grant.id,
      );
    },
    onError: (error) => {
      const title = intl.formatMessage(messages.saveFailed);
      saveFailure.show(title, goSvcErrorMessage(error, title));
    },
  });

  const removeGrant = useMutation({
    onMutate: accessFailure.clear,
    mutationFn: async (grant: ProjectGrant) => {
      try {
        await client.projectGrant.delete(organizationSlug, projectId, grant.id);
      } catch (error) {
        throw new Error(goSvcErrorMessage(error, intl.formatMessage(messages.removeFailed)), {
          cause: error,
        });
      }
    },
    onSuccess: async (_data, grant) => {
      setRemovingOwnGrant(null);
      removedGrant.remove(grant, intl.formatMessage(doneMarkMessages.removed), {
        canUndo: !isOwnGrant(grant),
      });
      await invalidateAccess();
    },
    onError: (error, grant) => {
      // The question about people's own access shows why itself.
      if (!isOwnGrant(grant)) accessFailure.show(intl.formatMessage(messages.removeFailed), error);
    },
  });

  const restoreGrant = useMutation({
    onMutate: accessFailure.clear,
    mutationFn: async (grant: ProjectGrant) => {
      try {
        return await client.projectGrant.create(organizationSlug, projectId, {
          ...(grant.principal.kind === "team"
            ? { teamId: grant.principal.teamId }
            : { workosUserId: grant.principal.workosUserId }),
          role: grant.role,
          locales: grant.locales,
        });
      } catch (error) {
        throw new Error(goSvcErrorMessage(error, intl.formatMessage(messages.restoreFailed)), {
          cause: error,
        });
      }
    },
    onSuccess: async (restored) => {
      await invalidateAccess();
      removedGrant.clear();
      done.show(intl.formatMessage(doneMarkMessages.restored), restored.grant.id);
    },
    onError: (error) => accessFailure.show(intl.formatMessage(messages.restoreFailed), error),
  });

  /** People can't give themselves access again, so there is no Undo for it. */
  function isOwnGrant(grant: ProjectGrant) {
    return grant.principal.kind === "user" && grant.principal.email === ownEmail;
  }

  const data = grantsQuery.data;
  const cannotManage = grantsQuery.isError && isForbiddenOrMissing(grantsQuery.error);

  const shareableTeams = useMemo(() => {
    const shared = new Set(
      (data?.grants ?? []).flatMap((grant) =>
        grant.principal.kind === "team" ? [grant.principal.teamId] : [],
      ),
    );
    return (teamsQuery.data ?? []).filter(
      (team) => !team.isVendor && team.id !== data?.owningTeam?.id && !shared.has(team.id),
    );
  }, [data, teamsQuery.data]);

  const shareablePeople = useMemo(() => {
    const shared = new Set(
      (data?.grants ?? []).flatMap((grant) =>
        grant.principal.kind === "user" ? [grant.principal.workosUserId] : [],
      ),
    );
    return (directoryQuery.data ?? []).filter((member) => !shared.has(member.workosUserId));
  }, [data, directoryQuery.data]);

  return (
    <Box display="grid" spacing="2u">
      <Box
        tagName="section"
        display="grid"
        spacing="2u"
        borderRadius="medium"
        border="standard"
        background="muted"
        padding="2u"
      >
        <ProjectSettingsSectionHeading
          icon={UsersThreeIcon}
          tone="grove"
          title={<FormattedMessage {...messages.title} />}
          description={<FormattedMessage {...messages.description} />}
          actions={
            data ? (
              <Button type="button" size="sm" onClick={() => setDialogGrant("new")}>
                <PlusIcon />
                <FormattedMessage {...messages.share} />
              </Button>
            ) : undefined
          }
        />

        {grantsQuery.isPending ? (
          <Box display="flex" alignX="center" paddingY="3u">
            <Spinner />
          </Box>
        ) : cannotManage ? (
          <Text size="small" tone="subtle">
            <FormattedMessage {...messages.notManager} />
          </Text>
        ) : grantsQuery.isError ? (
          <LoadError
            size="compact"
            title={grantsQuery.error.message}
            onRetry={() => void grantsQuery.refetch()}
          />
        ) : data ? (
          <>
            {data.owningTeam ? (
              <Box display="grid" spacing="0.5u">
                <Text tagName="span" size="xsmall" weight="medium" tone="subtle">
                  <FormattedMessage {...messages.owningTeamLabel} />
                </Text>
                <Row
                  spacing="1.5u"
                  alignY="center"
                  wrap="wrap"
                  constrainChildren={false}
                  width="auto"
                >
                  <Link
                    href={`/org/${organizationSlug}/settings/teams/${data.owningTeam.id}`}
                    className="flex w-fit items-center gap-2 text-sm font-medium hover:underline"
                  >
                    <UsersThreeIcon className="size-4" />
                    {data.owningTeam.name}
                  </Link>
                  <Row
                    role="group"
                    aria-label={intl.formatMessage(messages.owningTeamLanguagesLabel)}
                    spacing="0.5u"
                    pushToEnd
                    alignY="center"
                    wrap="wrap"
                    constrainChildren={false}
                    textSize="xsmall"
                    textTone="subtle"
                    width="auto"
                  >
                    {done.markAt(OWNING_TEAM)}
                    <GrantLocales locales={data.owningTeamLocales} intl={intl} />
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setIsEditingOwningTeamLocales(true)}
                    >
                      <PencilSimpleIcon />
                      <FormattedMessage {...messages.changeLanguages} />
                    </Button>
                  </Row>
                </Row>
                <Text tagName="span" size="small" tone="subtle">
                  <FormattedMessage {...messages.owningTeamHint} />
                </Text>
              </Box>
            ) : null}

            <Box display="grid" spacing="1u">
              <Text tagName="span" size="xsmall" weight="medium" tone="subtle">
                <FormattedMessage {...messages.sharedWithLabel} />
              </Text>
              {removedGrant.rows.length === 0 ? (
                <Text size="small" tone="subtle">
                  <FormattedMessage {...messages.empty} />
                </Text>
              ) : (
                <List variant="divided" density="compact" frame="outline">
                  {removedGrant.rows.map((grant) => (
                    <ListItem
                      key={grant.id}
                      flash={done.labelAt(grant.id) === intl.formatMessage(doneMarkMessages.added)}
                    >
                      {/* On a phone the buttons go under the text instead of over it. */}
                      <Box display="flex" spacing="1.5u" alignY="center" collapseBelow="small">
                        <Box display="grid" minWidth="0" flexSize="grow" spacing="0.5u">
                          <Row
                            spacing="1u"
                            alignY="center"
                            wrap="wrap"
                            constrainChildren={false}
                            width="auto"
                          >
                            <Text tagName="span" lineClamp={1} size="small" weight="medium">
                              {grantPrincipalName(grant)}
                            </Text>
                            <Badge variant="outline">
                              <FormattedMessage
                                {...(grant.principal.kind === "team"
                                  ? messages.teamBadge
                                  : messages.personBadge)}
                              />
                            </Badge>
                            {removedGrant.markAt(grant.id) ?? done.markAt(grant.id)}
                          </Row>
                          <Row
                            spacing="0.5u"
                            alignY="center"
                            wrap="wrap"
                            constrainChildren={false}
                            textSize="xsmall"
                            textTone="subtle"
                            width="auto"
                          >
                            {removedGrant.markAt(grant.id) ? (
                              <FormattedMessage {...messages.removedEffect} />
                            ) : (
                              <>
                                <Text tagName="span" size="inherit">
                                  {intl.formatMessage(ROLE_LABELS[grant.role])}
                                </Text>
                                <Text tagName="span" size="inherit" aria-hidden>
                                  ·
                                </Text>
                                <GrantLocales locales={grant.locales} intl={intl} />
                              </>
                            )}
                          </Row>
                        </Box>
                        {removedGrant.markAt(grant.id) ? (
                          isOwnGrant(grant) ? null : (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              // It takes the place of the Remove button that was just pressed.
                              autoFocus
                              pending={restoreGrant.isPending}
                              aria-label={intl.formatMessage(messages.undoRemove, {
                                name: grantPrincipalName(grant),
                              })}
                              onClick={() => restoreGrant.mutate(grant)}
                            >
                              <ArrowCounterClockwiseIcon />
                              <FormattedMessage {...doneMarkMessages.undo} />
                            </Button>
                          )
                        ) : (
                          <Row spacing="1u" alignY="center" width="auto">
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => setDialogGrant(grant)}
                            >
                              <PencilSimpleIcon />
                              <FormattedMessage {...messages.edit} />
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              disabled={removeGrant.isPending}
                              onClick={() =>
                                isOwnGrant(grant)
                                  ? setRemovingOwnGrant(grant)
                                  : removeGrant.mutate(grant)
                              }
                            >
                              <TrashIcon />
                              <FormattedMessage {...messages.remove} />
                            </Button>
                          </Row>
                        )}
                      </Box>
                    </ListItem>
                  ))}
                </List>
              )}
              {accessFailure.notice}
            </Box>
          </>
        ) : null}

        {data?.owningTeam && isEditingOwningTeamLocales ? (
          <OwningTeamLanguagesDialog
            teamName={data.owningTeam.name}
            targetLocales={data.targetLocales}
            initialLocales={data.owningTeamLocales}
            isSaving={saveOwningTeamLocales.isPending}
            failure={saveFailure.notice}
            onOpenChange={(open) => {
              if (open) return;
              setIsEditingOwningTeamLocales(false);
              saveFailure.clear();
            }}
            onSubmit={(locales) => saveOwningTeamLocales.mutate(locales)}
          />
        ) : null}

        {data && dialogGrant ? (
          <ProjectGrantDialog
            key={dialogGrant === "new" ? "new" : dialogGrant.id}
            grant={dialogGrant === "new" ? null : dialogGrant}
            targetLocales={data.targetLocales}
            teams={shareableTeams.map((team) => ({ id: team.id, label: team.name }))}
            people={shareablePeople.map((member) => ({
              id: member.workosUserId,
              label: member.email,
            }))}
            isLoading={teamsQuery.isPending || directoryQuery.isPending}
            isSaving={saveGrant.isPending}
            failure={saveFailure.notice}
            onOpenChange={(open) => {
              if (open) return;
              setDialogGrant(null);
              saveFailure.clear();
            }}
            onSubmit={(input) =>
              saveGrant.mutate({
                ...input,
                grantId: dialogGrant === "new" ? undefined : dialogGrant.id,
              })
            }
          />
        ) : null}

        <DeleteDialog
          open={removingOwnGrant !== null}
          onOpenChange={(open) => {
            if (open) return;
            setRemovingOwnGrant(null);
            removeGrant.reset();
          }}
          title={<FormattedMessage {...messages.removeOwnTitle} />}
          description={<FormattedMessage {...messages.removeOwnDescription} />}
          warning={<FormattedMessage {...messages.removeOwnWarning} />}
          icon={UserMinusIcon}
          confirmLabel={<FormattedMessage {...messages.removeOwnConfirm} />}
          pending={removeGrant.isPending}
          failure={
            removeGrant.error ? (
              <FailureNotice
                title={intl.formatMessage(messages.removeFailed)}
                reason={removeGrant.error.message}
              />
            ) : null
          }
          onConfirm={() => {
            if (removingOwnGrant) removeGrant.mutate(removingOwnGrant);
          }}
        />
      </Box>
      {data ? (
        <ProjectAccessPeopleSection
          people={accessPeopleQuery.data}
          isPending={accessPeopleQuery.isPending}
          error={accessPeopleQuery.isError ? accessPeopleQuery.error.message : null}
        />
      ) : null}
    </Box>
  );
}

/** Everyone who can see the project, and how: role, owning team, or a share. */
export function ProjectAccessPeopleSection({
  people,
  isPending,
  error,
}: {
  people: ProjectAccessPerson[] | undefined;
  isPending: boolean;
  error: string | null;
}) {
  const intl = useIntl();
  return (
    <Box
      tagName="section"
      display="grid"
      spacing="2u"
      borderRadius="medium"
      border="standard"
      background="muted"
      padding="2u"
    >
      <ProjectSettingsSectionHeading
        icon={UsersThreeIcon}
        tone="grove"
        title={<FormattedMessage {...messages.everyoneTitle} />}
        description={<FormattedMessage {...messages.everyoneDescription} />}
        actions={
          people ? (
            <Badge variant="secondary">
              <FormattedMessage {...messages.everyoneCount} values={{ count: people.length }} />
            </Badge>
          ) : undefined
        }
      />
      {isPending ? (
        <Box display="flex" alignX="center" paddingY="3u">
          <Spinner />
        </Box>
      ) : error || !people ? (
        <Text size="small" tone="critical">
          {error}
        </Text>
      ) : (
        <Table
          frame="card"
          stackBelow="medium"
          aria-label={intl.formatMessage(messages.everyoneTitle)}
        >
          <TableHeader background="muted">
            <TableRow>
              <TableHead>
                <FormattedMessage {...messages.columnPerson} />
              </TableHead>
              <TableHead width="wide">
                <FormattedMessage {...messages.columnAccessThrough} />
              </TableHead>
              <TableHead width="medium">
                <FormattedMessage {...messages.columnLanguages} />
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {people.map((person) => (
              <TableRow key={person.workosUserId}>
                <TableRowHeader weight="regular">
                  <Row spacing="1u" alignY="center" width="auto" minWidth="0">
                    <Avatar size="md">
                      {person.avatarUrl ? (
                        <AvatarImage src={person.avatarUrl} alt={accessPersonName(person)} />
                      ) : null}
                      <AvatarFallback identity={person.workosUserId}>
                        {identityInitials(accessPersonName(person))}
                      </AvatarFallback>
                    </Avatar>
                    <Rows spacing="0.25u" minWidth="0">
                      <Text tagName="span" lineClamp={1} size="small" weight="medium">
                        {accessPersonName(person)}
                      </Text>
                      {accessPersonName(person) !== person.email ? (
                        <Text tagName="span" lineClamp={1} size="xsmall" tone="subtle">
                          {person.email}
                        </Text>
                      ) : null}
                    </Rows>
                  </Row>
                </TableRowHeader>
                <TableCell label={<FormattedMessage {...messages.columnAccessThrough} />}>
                  <ProjectAccessPathList paths={person.access} />
                </TableCell>
                <TableCell label={<FormattedMessage {...messages.columnLanguages} />}>
                  <ProjectAccessLanguages paths={person.access} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </Box>
  );
}

/**
 * The languages a dialog offers: the project's targets, then any saved language that is no
 * longer one, so it can still be unchecked instead of being sent back on every save.
 */
export function languageChoices(targetLocales: string[], savedLocales: string[]): string[] {
  return [...new Set([...targetLocales, ...savedLocales])];
}

function OwningTeamLanguagesDialog({
  teamName,
  targetLocales,
  initialLocales,
  isSaving,
  failure,
  onOpenChange,
  onSubmit,
}: {
  teamName: string;
  targetLocales: string[];
  initialLocales: string[];
  isSaving: boolean;
  failure: ReactNode;
  onOpenChange: (open: boolean) => void;
  onSubmit: (locales: string[]) => void;
}) {
  const intl = useIntl();
  const [locales, setLocales] = useState<string[]>(initialLocales);
  const [localeChoices] = useState(() => languageChoices(targetLocales, initialLocales));

  return (
    <FormDialog
      open
      onOpenChange={(open) => {
        if (open || !isSaving) onOpenChange(open);
      }}
      title={<FormattedMessage {...messages.owningTeamLanguagesTitle} />}
      description={
        <FormattedMessage
          {...messages.owningTeamLanguagesDescription}
          values={{ team: teamName }}
        />
      }
      showDescription
      submitLabel={<FormattedMessage {...messages.save} />}
      pending={isSaving}
      failure={failure}
      note={
        locales.length === 0 ? (
          <FormattedMessage {...messages.allLanguagesNote} />
        ) : (
          <FormattedMessage {...messages.languageCount} values={{ count: locales.length }} />
        )
      }
      onSubmit={() => onSubmit(locales)}
    >
      <PickList label={intl.formatMessage(messages.languagesLabel)}>
        {localeChoices.map((locale) => (
          <PickRow
            key={locale}
            checked={locales.includes(locale)}
            disabled={isSaving}
            onCheckedChange={(checked) =>
              setLocales((current) =>
                checked
                  ? [...new Set([...current, locale])]
                  : current.filter((item) => item !== locale),
              )
            }
            title={<Language locale={locale} />}
          />
        ))}
      </PickList>
    </FormDialog>
  );
}

function GrantLocales({ locales, intl }: { locales: string[]; intl: IntlShape }) {
  if (locales.length === 0) {
    return (
      <Text tagName="span" size="inherit">
        {intl.formatMessage(messages.allLanguages)}
      </Text>
    );
  }
  return (
    <>
      {locales.map((locale) => (
        <Badge key={locale} variant="secondary">
          <Language locale={locale} show="name" />
        </Badge>
      ))}
    </>
  );
}

type PrincipalOption = { id: string; label: string };
type Principal = { kind: PrincipalKind; id: string; label: string };

/** Someone who gets access: a team's icon or a person's avatar. */
function principalIcon({ kind, id, label }: Principal) {
  return kind === "team" ? <TeamsIcon /> : <PersonAvatar userId={id} name={label} size="xs" />;
}

function ProjectGrantDialog({
  grant,
  targetLocales,
  teams,
  people,
  isLoading,
  isSaving,
  failure,
  onOpenChange,
  onSubmit,
}: {
  grant: ProjectGrant | null;
  targetLocales: string[];
  teams: PrincipalOption[];
  people: PrincipalOption[];
  /** The teams and people are on their way. */
  isLoading: boolean;
  isSaving: boolean;
  failure: ReactNode;
  onOpenChange: (open: boolean) => void;
  onSubmit: (input: GrantFormInput) => void;
}) {
  const intl = useIntl();
  const [principal, setPrincipal] = useState<Principal | null>(() =>
    grant
      ? {
          kind: grant.principal.kind,
          id:
            grant.principal.kind === "team" ? grant.principal.teamId : grant.principal.workosUserId,
          label: grantPrincipalName(grant),
        }
      : null,
  );
  const [isPrincipalMissing, setIsPrincipalMissing] = useState(false);
  const [role, setRole] = useState<ProjectGrantRole>(grant?.role ?? "translator");
  const [locales, setLocales] = useState<string[]>(grant?.locales ?? []);
  const [localeChoices] = useState(() => languageChoices(targetLocales, grant?.locales ?? []));

  const principalLabel = intl.formatMessage(messages.principalKindLabel);
  const roleLabel = intl.formatMessage(messages.roleLabel);
  const languagesLabel = intl.formatMessage(messages.languagesLabel);
  const optionsOf = (kind: PrincipalKind, choices: PrincipalOption[]) =>
    choices.map((choice) => {
      const option = { ...choice, kind };
      return {
        value: `${kind}:${choice.id}`,
        label: choice.label,
        icon: principalIcon(option),
        checked: principal?.kind === kind && principal.id === choice.id,
        onSelect: () => {
          setPrincipal(option);
          setIsPrincipalMissing(false);
        },
      };
    });

  return (
    <FormDialog
      open
      onOpenChange={(open) => {
        if (open || !isSaving) onOpenChange(open);
      }}
      title={
        <FormattedMessage {...(grant ? messages.dialogTitleEdit : messages.dialogTitleCreate)} />
      }
      description={<FormattedMessage {...messages.dialogDescription} />}
      submitLabel={<FormattedMessage {...(grant ? messages.save : messages.share)} />}
      pending={isSaving}
      failure={failure}
      onSubmit={() => {
        if (!principal) {
          setIsPrincipalMissing(true);
          return;
        }
        onSubmit({ principalKind: principal.kind, principalId: principal.id, role, locales });
      }}
    >
      <OptionRow
        label={principalLabel}
        error={isPrincipalMissing ? intl.formatMessage(messages.principalMissing) : null}
      >
        {grant && principal ? (
          <Box display="flex" alignY="center" spacing="1u" minWidth="0" paddingStart="1u">
            {principalIcon(principal)}
            <Text tagName="span" size="small" breakBehavior="word">
              {principal.label}
            </Text>
          </Box>
        ) : (
          <PropertyMenu
            showCaret
            name={principalLabel}
            icon={principal ? principalIcon(principal) : <MembersIcon />}
            empty={!principal}
            value={principal?.label ?? intl.formatMessage(messages.choosePrincipal)}
            searchPlaceholder={intl.formatMessage(messages.choosePrincipal)}
            loading={isLoading}
            disabled={isSaving}
            emptyMessage={intl.formatMessage(messages.nobodyToShareWith)}
            groups={[
              {
                id: "teams",
                heading: intl.formatMessage(messages.teamsHeading),
                options: optionsOf("team", teams),
              },
              {
                id: "people",
                heading: intl.formatMessage(messages.title),
                options: optionsOf("user", people),
              },
            ]}
          />
        )}
      </OptionRow>
      <OptionRow
        label={roleLabel}
        help={
          <>
            {intl.formatMessage(ROLE_DESCRIPTIONS[role])} {intl.formatMessage(messages.roleHint)}
          </>
        }
      >
        <OptionSelect
          label={roleLabel}
          value={role}
          disabled={isSaving}
          onValueChange={setRole}
          options={GRANT_ROLES.map((grantRole) => {
            const Icon = ROLE_ICONS[grantRole];
            return {
              value: grantRole,
              label: intl.formatMessage(ROLE_LABELS[grantRole]),
              description: intl.formatMessage(ROLE_DESCRIPTIONS[grantRole]),
              icon: <Icon />,
            };
          })}
        />
      </OptionRow>
      <OptionRow
        label={languagesLabel}
        help={locales.length === 0 ? intl.formatMessage(messages.allLanguagesNote) : null}
      >
        <LocalesMenu
          showCaret
          name={languagesLabel}
          placeholder={intl.formatMessage(messages.allLanguages)}
          value={locales}
          locales={localeChoices}
          disabled={isSaving}
          onValueChange={setLocales}
        />
      </OptionRow>
    </FormDialog>
  );
}
