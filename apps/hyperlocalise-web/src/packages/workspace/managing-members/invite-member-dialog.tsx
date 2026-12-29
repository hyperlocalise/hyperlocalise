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
import { useEffect, useState } from "react";
import { PaperPlaneRightIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { TeamsIcon } from "@/components/ui/app-icons";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { FormDialog, FormDialogText } from "@/components/ui/form-dialog";
import { Box } from "@/components/ui/layout/box";
import { LoadingValue } from "@/components/ui/loading-shapes";
import { OptionRow } from "@/components/ui/option-row";
import type { PlanLimitProps } from "@/components/ui/plan-limit";
import { PropertyMenu } from "@/components/ui/property-menu";
import { parseEmails } from "@/lib/primitives/parse-emails";
import { runBulk } from "@/lib/primitives/run-bulk/run-bulk";

import { inviteMemberDialogMessages as messages } from "./invite-member-dialog.messages";
import { membersPageContentMessages as pageMessages } from "./members-page-view.messages";
import { WorkspaceRoleSelect } from "./workspace-role-select";
import { getRoleDescription, type InviteTeam, type WorkspaceRole } from "./members";

export type InviteMemberInput = {
  email: string;
  role: WorkspaceRole;
  teamId?: string;
};

/** Invites one or more people by email. Those who couldn't be invited stay in the field. */
export function InviteMemberDialog({
  open,
  assignableRoles,
  teams,
  defaultTeamId,
  isLoadingTeams,
  teamsLoadError,
  seesEveryTeam,
  seats,
  onOpenChange,
  onInvite,
  onInvited,
}: {
  open: boolean;
  assignableRoles: WorkspaceRole[];
  teams: InviteTeam[];
  defaultTeamId: string;
  isLoadingTeams: boolean;
  teamsLoadError: string | null;
  /** Whether people with this role see every team, so that they don't need to join one. */
  seesEveryTeam: (role: WorkspaceRole) => boolean;
  /** The seats that are left. Null while it is not known. */
  seats?: PlanLimitProps | null;
  onOpenChange: (open: boolean) => void;
  onInvite: (input: InviteMemberInput) => Promise<unknown>;
  /** Some people were invited, also when others weren't. */
  onInvited: (emails: string[]) => void;
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const [text, setText] = useState("");
  const [emailError, setEmailError] = useState<string>();
  const [role, setRole] = useState<WorkspaceRole>("member");
  const [chosenTeamId, setTeamId] = useState<string | null>(null);
  const [isSending, setIsSending] = useState(false);

  useEffect(() => {
    if (!open) return;
    setText("");
    setEmailError(undefined);
    setRole("member");
    setTeamId(null);
    failure.clear();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only opening starts over
  }, [open]);

  const { emails, invalid } = parseEmails(text);
  // Others can see every team, so they don't need one.
  const needsTeam = !seesEveryTeam(role);
  const seatsLeft = seats?.limit.limit == null ? null : seats.limit.limit - seats.limit.used;
  const team = teams.find(({ id }) => id === (chosenTeamId ?? defaultTeamId));

  async function send() {
    failure.clear();
    if (invalid.length > 0 || emails.length === 0) {
      setEmailError(
        invalid.length > 0
          ? intl.formatMessage(messages.emailInvalid, {
              emails: intl.formatList(invalid, { type: "conjunction" }),
            })
          : intl.formatMessage(messages.emailRequired),
      );
      return;
    }
    setIsSending(true);
    const result = await runBulk({
      items: emails,
      run: ([email]) =>
        onInvite({ email: email!, role, ...(needsTeam && team ? { teamId: team.id } : {}) }),
    });
    setIsSending(false);
    if (result.succeeded.length > 0) onInvited(result.succeeded);
    if (result.failed.length === 0) {
      onOpenChange(false);
      return;
    }
    setText(result.failed.join("\n"));
    failure.show(
      intl.formatMessage(messages.failed, { count: result.failed.length }),
      result.firstError,
    );
  }

  const roleLabel = intl.formatMessage(pageMessages.roleLabel);
  const teamLabel = intl.formatMessage(pageMessages.teamLabel);

  return (
    <FormDialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!isSending) onOpenChange(nextOpen);
      }}
      title={<FormattedMessage {...pageMessages.inviteDialogTitle} />}
      description={<FormattedMessage {...pageMessages.inviteDialogDescription} />}
      showDescription
      submitLabel={<FormattedMessage {...messages.send} values={{ count: emails.length }} />}
      submitIcon={<PaperPlaneRightIcon data-icon="inline-start" />}
      submitDisabled={needsTeam && (isLoadingTeams || teamsLoadError !== null)}
      pending={isSending}
      failure={failure.notice}
      planLimit={seats}
      warning={
        seatsLeft !== null && seatsLeft > 0 && emails.length > seatsLeft && !isSending ? (
          <FormattedMessage
            {...messages.tooMany}
            values={{ people: emails.length, seats: seatsLeft }}
          />
        ) : null
      }
      note={
        emails.length > 1 ? (
          <FormattedMessage {...messages.people} values={{ count: emails.length }} />
        ) : null
      }
      onSubmit={() => void send()}
    >
      <FormDialogText
        label={intl.formatMessage(messages.emails)}
        placeholder={intl.formatMessage(messages.emailsPlaceholder)}
        value={text}
        error={emailError}
        disabled={isSending}
        onValueChange={(next) => {
          setText(next);
          setEmailError(undefined);
        }}
      />
      <Box>
        <OptionRow label={roleLabel} help={getRoleDescription(role, intl)}>
          <WorkspaceRoleSelect
            label={roleLabel}
            value={role}
            roles={assignableRoles}
            disabled={isSending}
            onValueChange={setRole}
          />
        </OptionRow>
        {needsTeam ? (
          <OptionRow
            label={teamLabel}
            error={teamsLoadError}
            help={
              teamsLoadError ? null : teams.length > 0 ? (
                <FormattedMessage {...pageMessages.teamDescription} />
              ) : isLoadingTeams ? null : (
                <FormattedMessage {...pageMessages.teamEmptyFallback} />
              )
            }
          >
            <PropertyMenu
              showCaret
              name={teamLabel}
              icon={<TeamsIcon />}
              empty={!team}
              value={
                team?.name ??
                (isLoadingTeams ? (
                  <LoadingValue label={intl.formatMessage(pageMessages.loading)} />
                ) : (
                  intl.formatMessage(messages.chooseTeam)
                ))
              }
              disabled={isSending || teams.length === 0}
              searchPlaceholder={intl.formatMessage(messages.chooseTeam)}
              groups={[
                {
                  id: "teams",
                  options: teams.map(({ id, name }) => ({
                    value: id,
                    label: name,
                    icon: <TeamsIcon />,
                    checked: id === team?.id,
                    onSelect: () => setTeamId(id),
                  })),
                },
              ]}
            />
          </OptionRow>
        ) : null}
      </Box>
    </FormDialog>
  );
}
