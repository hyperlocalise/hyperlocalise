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
import { FormattedMessage, useIntl } from "react-intl";

import { LocalesMenu } from "@/components/locale-menu/locales-menu";
import { MembersIcon, TeamsIcon } from "@/components/ui/app-icons";
import { FormDialog } from "@/components/ui/form-dialog";
import { Box } from "@/components/ui/layout/box";
import { OptionRow, OptionSelect } from "@/components/ui/option-row";
import { PersonAvatar } from "@/components/ui/person-avatar";
import { PropertyMenu } from "@/components/ui/property-menu";
import { Text } from "@/components/ui/typography";

import { GRANT_ROLES, ROLE_DESCRIPTIONS, ROLE_ICONS, ROLE_LABELS } from "../project-grant-roles";
import {
  grantPrincipalName,
  type ProjectGrant,
  type ProjectGrantRole,
  type ProjectShare,
} from "../project-sharing";
import { projectPeoplePanelMessages as messages } from "../project-sharing.messages";
import { languageChoices } from "./language-choices";

type PrincipalOption = { id: string; label: string };
type Principal = { kind: ProjectShare["principalKind"]; id: string; label: string };

/** Someone who gets access: a team's icon or a person's avatar. */
function principalIcon({ kind, id, label }: Principal) {
  return kind === "team" ? <TeamsIcon /> : <PersonAvatar userId={id} name={label} size="xs" />;
}

export function ProjectGrantDialog({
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
  onSubmit: (input: ProjectShare) => void;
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
  const optionsOf = (kind: ProjectShare["principalKind"], choices: PrincipalOption[]) =>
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
