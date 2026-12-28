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
import { useState, type ReactNode } from "react";
import { PaperPlaneRightIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { WORKSPACE_ROLE_ICONS } from "@/components/role-icons/role-icons";
import { FormDialog, FormDialogName } from "@/components/ui/form-dialog";
import { OptionRow, OptionSelect } from "@/components/ui/option-row";
import { parseEmails } from "@/lib/primitives/parse-emails";

import { myTeamMessages as messages } from "../my-team.messages";
import { TEAM_ROLES, TEAM_ROLE_LABELS, type TeamRole } from "../team-member";

const ROLE_HELP = {
  translator: messages.roleTranslatorHelp,
  reviewer: messages.roleReviewerHelp,
} as const satisfies Record<TeamRole, typeof messages.roleTranslator>;

/** Asks for the email address and role of the person to invite. */
export function InviteDialog({
  isSaving,
  failure,
  onOpenChange,
  onSubmit,
}: {
  isSaving: boolean;
  /** Says why no invitation was sent. */
  failure: ReactNode;
  onOpenChange: (open: boolean) => void;
  onSubmit: (input: { email: string; role: TeamRole }) => void;
}) {
  const intl = useIntl();
  const [email, setEmail] = useState("");
  const [emailError, setEmailError] = useState<string>();
  const [role, setRole] = useState<TeamRole>("translator");

  return (
    <FormDialog
      open
      onOpenChange={(open) => {
        if (open || !isSaving) onOpenChange(open);
      }}
      title={<FormattedMessage {...messages.inviteTitle} />}
      description={<FormattedMessage {...messages.inviteDescription} />}
      showDescription
      submitIcon={<PaperPlaneRightIcon data-icon="inline-start" />}
      submitLabel={<FormattedMessage {...messages.send} />}
      pending={isSaving}
      failure={failure}
      onSubmit={() => {
        const { emails, invalid } = parseEmails(email);
        if (emails.length !== 1 || invalid.length > 0) {
          setEmailError(intl.formatMessage(messages.emailInvalid));
          return;
        }
        onSubmit({ email: emails[0]!, role });
      }}
    >
      <FormDialogName
        label={intl.formatMessage(messages.emailLabel)}
        placeholder="name@company.com"
        value={email}
        error={emailError}
        disabled={isSaving}
        onValueChange={(next) => {
          setEmail(next);
          setEmailError(undefined);
        }}
      />
      <OptionRow
        label={<FormattedMessage {...messages.roleLabel} />}
        help={intl.formatMessage(ROLE_HELP[role])}
      >
        <OptionSelect
          label={intl.formatMessage(messages.roleLabel)}
          value={role}
          disabled={isSaving}
          onValueChange={setRole}
          options={TEAM_ROLES.map((option) => {
            const Icon = WORKSPACE_ROLE_ICONS[option];
            return {
              value: option,
              label: intl.formatMessage(TEAM_ROLE_LABELS[option]),
              icon: <Icon />,
            };
          })}
        />
      </OptionRow>
    </FormDialog>
  );
}
