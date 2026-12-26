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
import { PersonAvatar } from "@/components/ui/person-avatar";
import { LoadError } from "@/components/ui/load-error";
import { useState } from "react";
import { PlusIcon, TrashIcon, UserMinusIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DeleteDialog } from "@/components/ui/delete-dialog";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { List } from "@/components/ui/list";
import { PageHeader } from "@/components/ui/page-header";
import { PageShell } from "@/components/ui/page-shell";
import { Spinner } from "@/components/ui/spinner";
import { Text, TypographyP } from "@/components/ui/typography";
import { useAction } from "@/hooks/use-action";
import { useRemovedRow } from "@/hooks/use-removed-row";

import { AvailabilityBadge } from "@/packages/workspace/sharing-availability/availability-badge";

import { InviteDialog } from "./inviting-people/invite-dialog";
import { myTeamMessages as messages } from "./my-team.messages";
import { teamRoleLabel, type Team, type TeamMember, type TeamRole } from "./team-member";

const NO_MEMBERS: TeamMember[] = [];
const memberKey = (member: TeamMember) => member.id;

/** The people in a team, for the manager who invites and removes them. */
export function MyTeam({
  team,
  loadError,
  onInvite,
  onRemove,
  onReload,
}: {
  /** Undefined while it loads. */
  team: Team | undefined;
  /** Why the team didn't load, which may be empty. Undefined when nothing went wrong. */
  loadError?: string;
  /** Gives the id of the invited person. */
  onInvite: (input: { email: string; role: TeamRole }) => Promise<string>;
  onRemove: (member: TeamMember) => Promise<unknown>;
  /** Fetches the team again after a change. Done once `team` is the new one. */
  onReload: () => Promise<unknown>;
}) {
  const intl = useIntl();
  const [isInviteOpen, setIsInviteOpen] = useState(false);
  const [removing, setRemoving] = useState<TeamMember | null>(null);

  const done = useDoneMark();
  const removed = useRemovedRow(team?.members ?? NO_MEMBERS, memberKey);
  const inviteFailure = useFailureNotice();
  const invite = useAction({
    onStart: inviteFailure.clear,
    run: onInvite,
    onDone: async (memberId) => {
      setIsInviteOpen(false);
      await onReload();
      done.show(intl.formatMessage(messages.invitationSent), memberId);
    },
    onFail: (_input, error) => inviteFailure.show(intl.formatMessage(messages.inviteFailed), error),
  });

  const removeFailure = useFailureNotice();
  const remove = useAction({
    onStart: removeFailure.clear,
    run: onRemove,
    onDone: async (_result, member) => {
      removed.remove(member, intl.formatMessage(doneMarkMessages.removed));
      setRemoving(null);
      await onReload();
    },
    onFail: (_member, error) =>
      removeFailure.show(intl.formatMessage(messages.removeFailed), error),
  });

  const others = removed.rows.filter((member) => !member.isCurrentUser);

  return (
    <PageShell data-testid="page-my-team">
      <PageHeader
        title={team?.name ?? intl.formatMessage(messages.pageLabel)}
        actions={
          team ? (
            <Button type="button" width="full-on-mobile" onClick={() => setIsInviteOpen(true)}>
              <PlusIcon />
              <FormattedMessage {...messages.invite} />
            </Button>
          ) : null
        }
      >
        <TypographyP size="small" tone="subtle">
          <FormattedMessage {...messages.description} />
        </TypographyP>
      </PageHeader>

      {!team && loadError === undefined ? (
        <Box display="flex" alignX="center" paddingY="5u">
          <Spinner />
        </Box>
      ) : loadError !== undefined ? (
        <LoadError
          title={intl.formatMessage(messages.loadFailed)}
          description={loadError || undefined}
          onRetry={() => void onReload()}
        />
      ) : team ? (
        <List variant="divided" frame="outline">
          {removed.rows.map((member) => {
            const removedMark = removed.markAt(member.id);
            return (
              <Box
                tagName="li"
                key={member.id}
                display="flex"
                flexWrap="wrap"
                alignY="center"
                spacing="1.5u"
                paddingX="2u"
                paddingY="1.5u"
              >
                <PersonAvatar userId={member.id} name={member.name} size="default" />
                <Box display="grid" minWidth="0" flexSize="grow" spacing="0.25u">
                  <Row
                    spacing="1u"
                    alignY="center"
                    wrap="wrap"
                    constrainChildren={false}
                    width="auto"
                  >
                    <Text tagName="span" lineClamp={1} size="small" weight="medium">
                      {member.name}
                    </Text>
                    {member.isCurrentUser ? (
                      <Badge variant="secondary">
                        <FormattedMessage {...messages.you} />
                      </Badge>
                    ) : null}
                    {member.isManager ? (
                      <Badge variant="outline">
                        <FormattedMessage {...messages.manager} />
                      </Badge>
                    ) : null}
                    {member.isInvited ? (
                      <Badge variant="outline">
                        <FormattedMessage {...messages.invited} />
                      </Badge>
                    ) : null}
                    <AvailabilityBadge periods={member.availability} />
                    {removedMark ?? done.markAt(member.id)}
                  </Row>
                  <Text tagName="span" lineClamp={1} size="xsmall" tone="subtle">
                    {member.email} · {intl.formatMessage(teamRoleLabel(member.role))}
                  </Text>
                </Box>
                {member.canRemove && !removedMark ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setRemoving(member)}
                  >
                    <TrashIcon />
                    <FormattedMessage {...messages.remove} />
                  </Button>
                ) : null}
              </Box>
            );
          })}
          {others.length === 0 ? (
            <Box tagName="li" paddingX="2u" paddingY="3u" textSize="small" textTone="subtle">
              <FormattedMessage {...messages.empty} />
            </Box>
          ) : null}
        </List>
      ) : null}

      {isInviteOpen ? (
        <InviteDialog
          isSaving={invite.isPending}
          failure={inviteFailure.notice}
          onOpenChange={(open) => {
            setIsInviteOpen(open);
            inviteFailure.clear();
          }}
          onSubmit={(input) => invite.start(input)}
        />
      ) : null}

      <DeleteDialog
        open={removing !== null}
        onOpenChange={(open) => {
          if (open) return;
          setRemoving(null);
          removeFailure.clear();
        }}
        title={
          <FormattedMessage {...messages.removeTitle} values={{ name: removing?.name ?? "" }} />
        }
        description={<FormattedMessage {...messages.removeDescription} />}
        warning={<FormattedMessage {...messages.removeWarning} />}
        icon={UserMinusIcon}
        confirmLabel={<FormattedMessage {...messages.removeConfirm} />}
        pending={remove.isPending}
        failure={removeFailure.notice}
        onConfirm={() => {
          if (removing) remove.start(removing);
        }}
      />
    </PageShell>
  );
}
