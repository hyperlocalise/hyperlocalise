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
import type { ReactNode } from "react";
import { FormattedMessage } from "react-intl";

import { Label } from "@/components/ui/label";
import { Rows } from "@/components/ui/layout/rows";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Text } from "@/components/ui/typography";

import { choosingContentMessages as messages } from "./choosing-content.messages";

/** Chooses which connected account of a service an automation uses. */
export function ConnectionField({
  id,
  value,
  connections,
  placeholder,
  emptyHint,
  error,
  loadError,
  disabled,
  onChange,
}: {
  id: string;
  /** Empty while none is chosen. */
  value: string;
  connections: Array<{ id: string; displayName: string }>;
  placeholder: string;
  /** Says how to connect the service, when nothing is connected. */
  emptyHint: ReactNode;
  error?: string;
  /** Says that the chosen connection couldn't be read. */
  loadError?: ReactNode;
  disabled?: boolean;
  onChange: (connectionId: string) => void;
}) {
  const selected = connections.find((connection) => connection.id === value);

  return (
    <Rows spacing="1u">
      <Label htmlFor={id}>
        <FormattedMessage {...messages.connection} />
      </Label>
      {connections.length === 0 ? (
        <Text size="small" tone="subtle">
          {emptyHint}
        </Text>
      ) : (
        <Select
          value={value || undefined}
          onValueChange={(connectionId) => {
            if (connectionId) {
              onChange(connectionId);
            }
          }}
          disabled={disabled}
        >
          <SelectTrigger id={id} width="full" aria-invalid={Boolean(error)}>
            <SelectValue placeholder={placeholder}>{selected?.displayName}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            {connections.map((connection) => (
              <SelectItem key={connection.id} value={connection.id} label={connection.displayName}>
                {connection.displayName}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
      {error ? (
        <Text data-slot="field-error" size="small" tone="critical">
          {error}
        </Text>
      ) : null}
      {loadError ? (
        <Text size="small" tone="critical">
          {loadError}
        </Text>
      ) : null}
    </Rows>
  );
}
