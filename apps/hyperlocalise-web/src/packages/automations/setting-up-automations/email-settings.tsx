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
import { useState } from "react";
import { useIntl } from "react-intl";

import { OptionInput, OptionRow, OptionSelect, OptionText } from "@/components/ui/option-row";

import { automationEditorMessages as messages } from "./automation-editor.messages";
import type { AutomationToolSettings } from "./automation-tool";

function parseRecipients(text: string) {
  return text
    .split(/\n|,/)
    .map((value) => value.trim())
    .filter(Boolean);
}

/** Who gets the email, and who it comes from. */
export function EmailSettings({
  emailProviderConnected,
  settings: { disabled, errors, form, onChange },
}: {
  emailProviderConnected: boolean;
  settings: AutomationToolSettings;
}) {
  const intl = useIntl();
  const saved = form.emailRecipients.join("\n");
  // The text as it is typed. The form keeps addresses only, which would swallow every new line.
  const [draft, setDraft] = useState(saved);
  const recipients = parseRecipients(draft).join("\n") === saved ? draft : saved;
  const providerLabel = intl.formatMessage(messages.emailProviderLabel);
  const fromLabel = intl.formatMessage(messages.emailFromLabel);
  const recipientsLabel = intl.formatMessage(messages.recipientsLabel);
  return (
    <>
      <OptionRow label={recipientsLabel} error={errors.emailRecipients}>
        <OptionText
          label={recipientsLabel}
          value={recipients}
          invalid={Boolean(errors.emailRecipients)}
          disabled={disabled || !emailProviderConnected}
          placeholder={"ops@company.com\ndev@company.com"}
          onValueChange={(text) => {
            setDraft(text);
            onChange({ ...form, emailRecipients: parseRecipients(text) });
          }}
        />
      </OptionRow>
      <OptionRow label={fromLabel} error={errors.emailFrom}>
        <OptionInput
          label={fromLabel}
          width="full"
          inputMode="email"
          value={form.emailFrom}
          invalid={Boolean(errors.emailFrom)}
          disabled={disabled || !emailProviderConnected}
          placeholder={intl.formatMessage(messages.emailFromPlaceholder)}
          onValueChange={(emailFrom) => onChange({ ...form, emailFrom })}
        />
      </OptionRow>
      <OptionRow label={providerLabel}>
        <OptionSelect
          label={providerLabel}
          value={form.emailProvider}
          disabled={disabled}
          options={[
            { value: "resend", label: intl.formatMessage(messages.emailProviderResend) },
            { value: "sendgrid", label: intl.formatMessage(messages.emailProviderSendgrid) },
          ]}
          onValueChange={(emailProvider) => onChange({ ...form, emailProvider })}
        />
      </OptionRow>
    </>
  );
}
