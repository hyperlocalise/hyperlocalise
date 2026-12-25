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
import { useEffect, useState, type ReactNode } from "react";
import { CheckIcon } from "@phosphor-icons/react";

import { FormDialog } from "@/components/ui/form-dialog";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { OptionRow } from "@/components/ui/option-row";
import { PersonAvatar, type Person } from "@/components/ui/person-avatar";
import { Text } from "@/components/ui/typography";

/** Gives someone another role, in the workspace or in a team. */
export function ChangeRoleDialog<Role extends string>({
  person,
  email,
  role: currentRole,
  title,
  description,
  roleLabel,
  roleHelp,
  roleSelect,
  warning,
  submitLabel,
  isSaving,
  failure,
  onOpenChange,
  onSubmit,
}: {
  /** The dialog is open while there is one. */
  person: Person | null;
  /** Under the name, when the name isn't the email. */
  email?: string;
  role: Role;
  title: ReactNode;
  description: ReactNode;
  roleLabel: string;
  /** What the role can do. */
  roleHelp: (role: Role) => ReactNode;
  roleSelect: (props: {
    value: Role;
    disabled: boolean;
    onValueChange: (role: Role) => void;
  }) => ReactNode;
  warning?: (role: Role) => ReactNode;
  submitLabel: ReactNode;
  isSaving: boolean;
  /** The `notice` of `useFailureNotice`. */
  failure: ReactNode;
  onOpenChange: (open: boolean) => void;
  onSubmit: (role: Role) => void;
}) {
  const [role, setRole] = useState(currentRole);
  // The person stays while the dialog closes, so that it doesn't empty first.
  const [shown, setShown] = useState(person);
  if (person && person !== shown) setShown(person);

  useEffect(() => {
    if (person) setRole(currentRole);
  }, [person, currentRole]);

  return (
    <FormDialog
      open={person !== null}
      onOpenChange={(open) => {
        if (!isSaving) onOpenChange(open);
      }}
      title={title}
      description={description}
      submitLabel={submitLabel}
      submitIcon={<CheckIcon data-icon="inline-start" />}
      submitDisabled={role === currentRole}
      pending={isSaving}
      warning={warning?.(role)}
      failure={failure}
      onSubmit={() => onSubmit(role)}
    >
      {shown ? (
        <Row spacing="1.5u" alignY="center">
          <PersonAvatar {...shown} size="lg" />
          <Box minWidth="0">
            <Text weight="medium" breakBehavior="anywhere">
              {shown.name}
            </Text>
            {email && email !== shown.name ? (
              <Text size="small" tone="subtle" breakBehavior="anywhere">
                {email}
              </Text>
            ) : null}
          </Box>
        </Row>
      ) : null}
      <OptionRow label={roleLabel} help={roleHelp(role)}>
        {roleSelect({ value: role, disabled: isSaving, onValueChange: setRole })}
      </OptionRow>
    </FormDialog>
  );
}
