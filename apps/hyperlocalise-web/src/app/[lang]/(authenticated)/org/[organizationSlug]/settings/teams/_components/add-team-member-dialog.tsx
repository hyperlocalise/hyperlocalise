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
import { PlusIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { useFailureNotice } from "@/components/ui/failure-notice";
import { FormDialog } from "@/components/ui/form-dialog";
import { Box } from "@/components/ui/layout/box";
import { Rows } from "@/components/ui/layout/rows";
import { LoadError } from "@/components/ui/load-error";
import { MiddleCutText } from "@/components/ui/middle-cut-text";
import { OptionRow } from "@/components/ui/option-row";
import { PersonAvatar } from "@/components/ui/person-avatar";
import { PickList, PickRow } from "@/components/ui/pick-row";
import { SearchField } from "@/components/ui/search-field";
import { Skeleton } from "@/components/ui/skeleton";
import { Text } from "@/components/ui/typography";
import { runBulk } from "@/lib/primitives/run-bulk/run-bulk";
import type { TeamRole } from "@/lib/teams/team.schema";

import { TeamRoleSelect } from "../../_components/role-selects";

import { addTeamMemberDialogMessages as messages } from "./add-team-member-dialog.messages";
import type { OrganizationMemberDirectoryEntry } from "./teams-api";
import { getTeamRoleDescription } from "./teams-settings-view-model";

/** Adds people of the workspace to a team, several at once. */
export function AddTeamMemberDialog({
  open,
  assignableMembers,
  isLoading = false,
  loadError = null,
  isVendorTeam = false,
  onOpenChange,
  onRetry,
  onAdd,
  onAdded,
}: {
  open: boolean;
  assignableMembers: OrganizationMemberDirectoryEntry[];
  /** The people of the workspace are on their way. */
  isLoading?: boolean;
  loadError?: string | null;
  /** A vendor team: the person will see only their tasks and leave their other teams. */
  isVendorTeam?: boolean;
  onOpenChange: (open: boolean) => void;
  onRetry?: () => void;
  onAdd: (input: { workosUserId: string; role: TeamRole }) => Promise<unknown>;
  /** Some people were added, also when others weren't. */
  onAdded: (workosUserIds: string[]) => void;
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const [chosenIds, setChosenIds] = useState<readonly string[]>([]);
  const [role, setRole] = useState<TeamRole>("member");
  const [search, setSearch] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setChosenIds([]);
    setRole("member");
    setSearch("");
    failure.clear();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only opening starts over
  }, [open]);

  const query = search.trim().toLowerCase();
  const found = assignableMembers.filter(({ email }) => email.toLowerCase().includes(query));
  // Someone who joined the team meanwhile is not in the list any more.
  const chosen = assignableMembers.filter(({ workosUserId }) => chosenIds.includes(workosUserId));
  const roleLabel = intl.formatMessage(messages.roleLabel);
  const everyoneIsOnTeam = !isLoading && !loadError && assignableMembers.length === 0;

  async function add() {
    failure.clear();
    setIsSaving(true);
    const result = await runBulk({
      items: chosen.map(({ workosUserId }) => workosUserId),
      run: ([workosUserId]) => onAdd({ workosUserId: workosUserId!, role }),
    });
    setIsSaving(false);
    if (result.succeeded.length > 0) onAdded(result.succeeded);
    if (result.failed.length === 0) {
      onOpenChange(false);
      return;
    }
    setChosenIds(result.failed);
    failure.show(
      intl.formatMessage(messages.failed, { count: result.failed.length }),
      result.firstError,
    );
  }

  return (
    <FormDialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!isSaving) onOpenChange(nextOpen);
      }}
      title={<FormattedMessage {...messages.title} />}
      description={<FormattedMessage {...messages.description} />}
      top={
        everyoneIsOnTeam ? null : (
          <SearchField
            value={search}
            onValueChange={setSearch}
            label={intl.formatMessage(messages.search)}
            placeholder={intl.formatMessage(messages.search)}
          />
        )
      }
      properties={
        everyoneIsOnTeam ? null : (
          <Box paddingX="1u" width="full">
            <OptionRow label={roleLabel} help={getTeamRoleDescription(role, intl, isVendorTeam)}>
              <TeamRoleSelect
                label={roleLabel}
                value={role}
                isVendorTeam={isVendorTeam}
                disabled={isSaving}
                onValueChange={setRole}
              />
            </OptionRow>
          </Box>
        )
      }
      warning={
        isVendorTeam && !everyoneIsOnTeam ? (
          <FormattedMessage {...messages.vendorDescription} />
        ) : null
      }
      failure={failure.notice}
      note={
        chosen.length > 1 ? (
          <FormattedMessage {...messages.people} values={{ count: chosen.length }} />
        ) : null
      }
      submitLabel={<FormattedMessage {...messages.addMember} values={{ count: chosen.length }} />}
      submitIcon={<PlusIcon data-icon="inline-start" />}
      submitDisabled={chosen.length === 0}
      pending={isSaving}
      onSubmit={() => void add()}
    >
      {isLoading ? (
        <SkeletonRows />
      ) : loadError ? (
        <LoadError title={loadError} onRetry={onRetry} size="compact" frame="none" />
      ) : everyoneIsOnTeam || found.length === 0 ? (
        <Text size="small" tone="subtle">
          <FormattedMessage
            {...(everyoneIsOnTeam ? messages.everyoneAlreadyOnTeam : messages.nobodyFound)}
          />
        </Text>
      ) : (
        <PickList label={intl.formatMessage(messages.memberLabel)}>
          {found.map(({ workosUserId, email }) => (
            <PickRow
              key={workosUserId}
              checked={chosenIds.includes(workosUserId)}
              disabled={isSaving}
              onCheckedChange={(checked) =>
                setChosenIds((current) =>
                  checked
                    ? [...current, workosUserId]
                    : current.filter((id) => id !== workosUserId),
                )
              }
              leading={<PersonAvatar userId={workosUserId} name={email} size="xs" />}
              title={<MiddleCutText>{email}</MiddleCutText>}
            />
          ))}
        </PickList>
      )}
    </FormDialog>
  );
}

function SkeletonRows() {
  return (
    <Rows spacing="1u">
      <Skeleton shape="control" width="full" height={7} />
      <Skeleton shape="control" width="full" height={7} />
      <Skeleton shape="control" width="full" height={7} />
    </Rows>
  );
}
