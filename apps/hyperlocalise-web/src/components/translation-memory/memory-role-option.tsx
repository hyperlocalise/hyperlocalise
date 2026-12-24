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
import { EyeIcon, PencilSimpleIcon, SealCheckIcon } from "@phosphor-icons/react";
import { useIntl } from "react-intl";

import { OptionSelect } from "@/components/ui/option-row";
import type { MemoryAttachmentRole } from "@/lib/go-svc/go-svc-client.types";

import { memoryRoleSelectMessages as messages } from "./memory-role-select.messages";

const ROLES = [
  {
    value: "working",
    label: messages.working,
    description: messages.workingDescription,
    icon: <PencilSimpleIcon aria-hidden className="size-4 text-primary" />,
  },
  {
    value: "master",
    label: messages.master,
    description: messages.masterDescription,
    icon: <SealCheckIcon aria-hidden className="size-4 text-success" />,
  },
  {
    value: "reference",
    label: messages.reference,
    description: messages.referenceDescription,
    icon: <EyeIcon aria-hidden className="size-4" />,
  },
] as const;

/**
 * How a project uses a translation memory, for its `OptionEntry` in a dialog. `MemoryRoleSelect` is
 * the one for a page.
 */
export function MemoryRoleOption({
  name,
  role,
  readOnly = false,
  disabled,
  onRoleChange,
}: {
  /** The name of the memory. */
  name: string;
  role: MemoryAttachmentRole;
  /** An external, draft or archived memory can only be a reference. */
  readOnly?: boolean;
  disabled?: boolean;
  onRoleChange: (role: MemoryAttachmentRole) => void;
}) {
  const intl = useIntl();
  return (
    <OptionSelect<MemoryAttachmentRole>
      label={intl.formatMessage(messages.roleOf, { name })}
      value={role}
      disabled={disabled}
      options={ROLES.filter(
        ({ value }) => !readOnly || value === "reference" || value === role,
      ).map(({ value, label, description, icon }) => ({
        value,
        label: intl.formatMessage(label),
        description: intl.formatMessage(description),
        icon,
      }))}
      onValueChange={onRoleChange}
    />
  );
}
