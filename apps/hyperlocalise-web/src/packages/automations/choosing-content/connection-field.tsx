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
import { PlugIcon } from "@phosphor-icons/react";
import { useIntl } from "react-intl";

import { OptionRow, OptionSelect } from "@/components/ui/option-row";

import { choosingContentMessages as messages } from "./choosing-content.messages";
import { OptionNote } from "./option-note";

/** Chooses which connected account of a service an automation uses. */
export function ConnectionField({
  value,
  connections,
  placeholder,
  emptyHint,
  error,
  disabled,
  onChange,
}: {
  /** Empty while none is chosen. */
  value: string;
  connections: readonly { id: string; displayName: string }[];
  placeholder: string;
  /** Says how to connect the service, when nothing is connected. */
  emptyHint: ReactNode;
  /** The connection is missing, or couldn't be read. */
  error?: ReactNode;
  disabled?: boolean;
  onChange: (connectionId: string) => void;
}) {
  const label = useIntl().formatMessage(messages.connection);
  return (
    <OptionRow label={label} error={error}>
      {connections.length === 0 ? (
        <OptionNote>{emptyHint}</OptionNote>
      ) : (
        <OptionSelect
          label={label}
          value={value}
          placeholder={placeholder}
          options={connections.map(({ id, displayName }) => ({
            value: id,
            label: displayName,
            icon: <PlugIcon />,
          }))}
          disabled={disabled}
          onValueChange={onChange}
        />
      )}
    </OptionRow>
  );
}
