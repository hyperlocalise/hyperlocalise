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
import { FormattedMessage, useIntl } from "react-intl";

import { Rows } from "@/components/ui/layout/rows";
import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import type { MemoryAttachmentRole } from "@/lib/go-svc/go-svc-client.types";

import { memoryRoleSelectMessages as messages } from "./memory-role-select.messages";

const ROLES = [
  { role: "working", label: messages.working, description: messages.workingDescription },
  { role: "master", label: messages.master, description: messages.masterDescription },
  { role: "reference", label: messages.reference, description: messages.referenceDescription },
] as const satisfies readonly {
  role: MemoryAttachmentRole;
  label: typeof messages.working;
  description: typeof messages.working;
}[];

/**
 * Picks how a project uses an attached translation memory. A Master TM also gets the switch that
 * promotes approved translations when a task chain finishes.
 */
export function MemoryRoleSelect({
  id,
  role,
  autoPromote,
  disabled,
  masterDisabled,
  workingDisabled,
  onRoleChange,
  onAutoPromoteChange,
}: {
  id: string;
  role: MemoryAttachmentRole;
  autoPromote: boolean;
  disabled?: boolean;
  /** An external, draft or archived memory cannot be a Master TM. */
  masterDisabled?: boolean;
  /** A memory that cannot take writes cannot be a Working TM. */
  workingDisabled?: boolean;
  onRoleChange: (role: MemoryAttachmentRole) => void;
  onAutoPromoteChange: (autoPromote: boolean) => void;
}) {
  const intl = useIntl();
  const current = ROLES.find((item) => item.role === role) ?? ROLES[2];

  return (
    // The switch comes first so the role select stays at the row's end on every row.
    <Row
      spacing="1.5u"
      alignX="end"
      alignY="center"
      wrap="wrap"
      constrainChildren={false}
      width="auto"
    >
      {role === "master" ? (
        <label className="flex items-center gap-2 text-sm text-muted-foreground">
          <Switch
            size="sm"
            checked={autoPromote}
            disabled={disabled}
            onCheckedChange={(checked) => onAutoPromoteChange(checked)}
          />
          <FormattedMessage {...messages.autoPromote} />
        </label>
      ) : null}
      <Select
        value={role}
        disabled={disabled}
        onValueChange={(value) => {
          if (value && value !== role) onRoleChange(value as MemoryAttachmentRole);
        }}
      >
        <SelectTrigger
          id={id}
          size="sm"
          className="min-w-32"
          aria-label={intl.formatMessage(messages.roleLabel)}
        >
          <SelectValue>{intl.formatMessage(current.label)}</SelectValue>
        </SelectTrigger>
        <SelectContent align="end" alignItemWithTrigger={false} className="min-w-64">
          {ROLES.map((item) => (
            <SelectItem
              key={item.role}
              value={item.role}
              label={intl.formatMessage(item.label)}
              disabled={
                item.role !== role &&
                ((item.role === "master" && masterDisabled) ||
                  (item.role === "working" && workingDisabled))
              }
            >
              <Rows tagName="span" spacing="0.25u">
                <Text tagName="span" size="small" tone="content">
                  <FormattedMessage {...item.label} />
                </Text>
                <Text tagName="span" size="xsmall" tone="subtle">
                  <FormattedMessage {...item.description} />
                </Text>
              </Rows>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </Row>
  );
}
