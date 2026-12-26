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
import { useIntl, type MessageDescriptor } from "react-intl";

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

/** What happens to translations the service already has. */
export type ExistingTranslationPolicy = "seed_empty" | "refresh_imported" | "overwrite_all";

/** The choices, in the order that they are listed. */
export const EXISTING_TRANSLATION_POLICIES: ReadonlyArray<{
  value: ExistingTranslationPolicy;
  label: MessageDescriptor;
}> = [
  { value: "seed_empty", label: messages.policySeedEmpty },
  { value: "refresh_imported", label: messages.policyRefreshImported },
  { value: "overwrite_all", label: messages.policyOverwriteAll },
];

/** Chooses what happens to translations the service already has. */
export function ExistingTranslationsField({
  id,
  label,
  hint,
  value,
  onChange,
}: {
  id: string;
  label: ReactNode;
  hint?: ReactNode;
  value: ExistingTranslationPolicy;
  onChange: (value: ExistingTranslationPolicy) => void;
}) {
  const intl = useIntl();
  const selected = EXISTING_TRANSLATION_POLICIES.find((policy) => policy.value === value);

  return (
    <Rows spacing="1u">
      <Label htmlFor={id}>{label}</Label>
      <Select
        value={value}
        onValueChange={(next) => {
          const policy = EXISTING_TRANSLATION_POLICIES.find((entry) => entry.value === next);
          if (policy) {
            onChange(policy.value);
          }
        }}
      >
        <SelectTrigger id={id} width="full">
          <SelectValue>{selected ? intl.formatMessage(selected.label) : null}</SelectValue>
        </SelectTrigger>
        <SelectContent>
          {EXISTING_TRANSLATION_POLICIES.map((policy) => (
            <SelectItem
              key={policy.value}
              value={policy.value}
              label={intl.formatMessage(policy.label)}
            >
              {intl.formatMessage(policy.label)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {hint ? (
        <Text size="small" tone="subtle">
          {hint}
        </Text>
      ) : null}
    </Rows>
  );
}
