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
import { useMemo, useState, type ReactElement, type ReactNode } from "react";
import {
  ArrowCounterClockwiseIcon,
  PencilSimpleIcon,
  PlusIcon,
  TrashIcon,
  UserMinusIcon,
  UsersThreeIcon,
} from "@phosphor-icons/react";
import { FormattedMessage, useIntl, type IntlShape } from "react-intl";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DeleteDialog } from "@/components/ui/delete-dialog";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { Language } from "@/components/ui/language";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { List, ListItem } from "@/components/ui/list";
import { LoadError } from "@/components/ui/load-error";
import { Spinner } from "@/components/ui/spinner";
import { Text } from "@/components/ui/typography";
import { useAction } from "@/hooks/use-action";
import { useRemovedRow } from "@/hooks/use-removed-row";
import { ProjectSettingsSectionHeading } from "@/packages/projects/editing-project-settings/project-settings-section-heading";

import { OwningTeamLanguagesDialog } from "./choosing-access/owning-team-languages-dialog";
import { ProjectGrantDialog } from "./choosing-access/project-grant-dialog";
import { ROLE_LABELS } from "./project-grant-roles";
import {
  grantPrincipalName,
  type ProjectGrant,
  type ProjectShare,
  type ProjectShareChoices,
  type ProjectSharing,
} from "./project-sharing";
import { projectPeoplePanelMessages as messages } from "./project-sharing.messages";

/** Where "Saved" shows after the owning team's languages changed; grants use their own ID. */
const OWNING_TEAM = "owning-team";
const NO_GRANTS: ProjectGrant[] = [];
const grantKey = (grant: ProjectGrant) => grant.id;

/** The team a project belongs to and who it is shared with, for people who may change both. */
export function ProjectSharingPanel({
  sharing: data,
  isLoading,
  cannotManage,
  loadError,
  choices,
  ownEmail,
  renderTeamLink,
  onRetry,
  onReload,
  onShareOpenChange,
  onSaveOwningTeamLocales,
  onAddGrant,
  onChangeGrant,
  onRemoveGrant,
}: {
  sharing: ProjectSharing | undefined;
  isLoading: boolean;
  /** The person may see the project, but not who it is shared with. */
  cannotManage: boolean;
  loadError: string | null;
  choices: ProjectShareChoices;
  /** People can't give themselves access again, so their own share asks before it goes. */
  ownEmail: string | undefined;
  renderTeamLink: (
    teamId: string,
    props: { className: string; children: ReactNode },
  ) => ReactElement;
  onRetry: () => void;
  /** Loads who has access again after a change. */
  onReload: () => Promise<void>;
  /** The dialog for a new share opened, which needs the choices, or closed. */
  onShareOpenChange: (open: boolean) => void;
  onSaveOwningTeamLocales: (locales: string[]) => Promise<unknown>;
  onAddGrant: (share: ProjectShare) => Promise<{ id: string }>;
  onChangeGrant: (
    grantId: string,
    change: Pick<ProjectShare, "role" | "locales">,
  ) => Promise<{ id: string }>;
  onRemoveGrant: (grantId: string) => Promise<unknown>;
}) {
  const intl = useIntl();
  const [dialogGrant, setDialogGrant] = useState<ProjectGrant | "new" | null>(null);
  const [removingOwnGrant, setRemovingOwnGrant] = useState<ProjectGrant | null>(null);
  const [isEditingOwningTeamLocales, setIsEditingOwningTeamLocales] = useState(false);

  const done = useDoneMark();
  const accessFailure = useFailureNotice();
  const ownFailure = useFailureNotice();
  const saveFailure = useFailureNotice();
  const removedGrant = useRemovedRow(data?.grants ?? NO_GRANTS, grantKey);

  function openDialog(grant: ProjectGrant | "new") {
    setDialogGrant(grant);
    if (grant === "new") onShareOpenChange(true);
  }

  function closeDialog() {
    setDialogGrant(null);
    onShareOpenChange(false);
  }

  const saveOwningTeamLocales = useAction({
    onStart: saveFailure.clear,
    run: onSaveOwningTeamLocales,
    onDone: async () => {
      setIsEditingOwningTeamLocales(false);
      await onReload();
      done.show(intl.formatMessage(doneMarkMessages.saved), OWNING_TEAM);
    },
    onFail: (_locales, error) =>
      saveFailure.show(intl.formatMessage(messages.owningTeamLanguagesSaveFailed), error),
  });

  const saveGrant = useAction({
    onStart: saveFailure.clear,
    run: ({ grantId, ...share }: ProjectShare & { grantId?: string }) =>
      grantId
        ? onChangeGrant(grantId, { role: share.role, locales: share.locales })
        : onAddGrant(share),
    onDone: async (saved, { grantId }) => {
      closeDialog();
      await onReload();
      done.show(
        intl.formatMessage(grantId ? doneMarkMessages.saved : doneMarkMessages.added),
        saved.id,
      );
    },
    onFail: (_share, error) => saveFailure.show(intl.formatMessage(messages.saveFailed), error),
  });

  const removeGrant = useAction({
    onStart: () => {
      accessFailure.clear();
      ownFailure.clear();
    },
    run: (grant: ProjectGrant) => onRemoveGrant(grant.id),
    onDone: async (_result, grant) => {
      setRemovingOwnGrant(null);
      removedGrant.remove(grant, intl.formatMessage(doneMarkMessages.removed), {
        canUndo: !isOwnGrant(grant),
      });
      await onReload();
    },
    onFail: (grant, error) =>
      // The question about people's own access shows why itself.
      (isOwnGrant(grant) ? ownFailure : accessFailure).show(
        intl.formatMessage(messages.removeFailed),
        error,
      ),
  });

  const restoreGrant = useAction({
    onStart: accessFailure.clear,
    run: (grant: ProjectGrant) =>
      onAddGrant({
        principalKind: grant.principal.kind,
        principalId:
          grant.principal.kind === "team" ? grant.principal.teamId : grant.principal.workosUserId,
        role: grant.role,
        locales: grant.locales,
      }),
    onDone: async (restored) => {
      await onReload();
      removedGrant.clear();
      done.show(intl.formatMessage(doneMarkMessages.restored), restored.id);
    },
    onFail: (_grant, error) =>
      accessFailure.show(intl.formatMessage(messages.restoreFailed), error),
  });

  /** People can't give themselves access again, so there is no Undo for it. */
  function isOwnGrant(grant: ProjectGrant) {
    return grant.principal.kind === "user" && grant.principal.email === ownEmail;
  }

  const shareableTeams = useMemo(() => {
    const shared = new Set(
      (data?.grants ?? []).flatMap((grant) =>
        grant.principal.kind === "team" ? [grant.principal.teamId] : [],
      ),
    );
    return choices.teams.filter(
      (team) => !team.isVendor && team.id !== data?.owningTeam?.id && !shared.has(team.id),
    );
  }, [choices.teams, data]);

  const shareablePeople = useMemo(() => {
    const shared = new Set(
      (data?.grants ?? []).flatMap((grant) =>
        grant.principal.kind === "user" ? [grant.principal.workosUserId] : [],
      ),
    );
    return choices.people.filter((member) => !shared.has(member.workosUserId));
  }, [choices.people, data]);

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
        title={<FormattedMessage {...messages.title} />}
        description={<FormattedMessage {...messages.description} />}
        actions={
          data ? (
            <Button type="button" size="sm" onClick={() => openDialog("new")}>
              <PlusIcon />
              <FormattedMessage {...messages.share} />
            </Button>
          ) : undefined
        }
      />

      {isLoading ? (
        <Box display="flex" alignX="center" paddingY="3u">
          <Spinner />
        </Box>
      ) : cannotManage ? (
        <Text size="small" tone="subtle">
          <FormattedMessage {...messages.notManager} />
        </Text>
      ) : loadError ? (
        <LoadError size="compact" title={loadError} onRetry={onRetry} />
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
                {renderTeamLink(data.owningTeam.id, {
                  className: "flex w-fit items-center gap-2 text-sm font-medium hover:underline",
                  children: (
                    <>
                      <UsersThreeIcon className="size-4" />
                      {data.owningTeam.name}
                    </>
                  ),
                })}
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
                            onClick={() => restoreGrant.start(grant)}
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
                            onClick={() => openDialog(grant)}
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
                                : removeGrant.start(grant)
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
          onSubmit={(locales) => saveOwningTeamLocales.start(locales)}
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
          isLoading={choices.isLoading}
          isSaving={saveGrant.isPending}
          failure={saveFailure.notice}
          onOpenChange={(open) => {
            if (open) return;
            closeDialog();
            saveFailure.clear();
          }}
          onSubmit={(input) =>
            saveGrant.start({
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
          ownFailure.clear();
        }}
        title={<FormattedMessage {...messages.removeOwnTitle} />}
        description={<FormattedMessage {...messages.removeOwnDescription} />}
        warning={<FormattedMessage {...messages.removeOwnWarning} />}
        icon={UserMinusIcon}
        confirmLabel={<FormattedMessage {...messages.removeOwnConfirm} />}
        pending={removeGrant.isPending}
        failure={ownFailure.notice}
        onConfirm={() => {
          if (removingOwnGrant) removeGrant.start(removingOwnGrant);
        }}
      />
    </Box>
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
