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

import { OptionRow, OptionSelect } from "@/components/ui/option-row";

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
  hint,
  value,
  disabled,
  onChange,
}: {
  hint?: ReactNode;
  value: ExistingTranslationPolicy;
  disabled?: boolean;
  onChange: (value: ExistingTranslationPolicy) => void;
}) {
  const intl = useIntl();
  const label = intl.formatMessage(messages.existingTranslations);
  return (
    <OptionRow label={label} help={hint}>
      <OptionSelect
        label={label}
        value={value}
        options={EXISTING_TRANSLATION_POLICIES.map((policy) => ({
          value: policy.value,
          label: intl.formatMessage(policy.label),
        }))}
        disabled={disabled}
        onValueChange={onChange}
      />
    </OptionRow>
  );
}
