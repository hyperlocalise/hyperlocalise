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
import { GlobeIcon } from "@phosphor-icons/react";
import type { ReactElement, ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { MembersIcon } from "@/components/ui/app-icons";
import { Button } from "@/components/ui/button";
import { OptionRow, OptionSelect } from "@/components/ui/option-row";
import { useViewOnly } from "@/components/ui/view-only-fields";

import { audienceSelectorMessages as messages } from "./audience-selector.messages";

const EVERYONE = "none";

/** Which audience sees something, as a row, with a link to the chosen one. */
export function HyperlabAudienceSelector({
  audiences,
  value,
  onChange,
  label,
  help,
  unsaved,
  renderAudienceLink,
}: {
  audiences: readonly { id: string; name: string }[];
  value: string;
  onChange: (next: string) => void;
  /** "Audience" when left out. */
  label?: string;
  help?: ReactNode;
  /** Changed on a page that isn't saved yet. */
  unsaved?: boolean;
  /** A link without content, to the chosen audience. */
  renderAudienceLink: (audienceId: string) => ReactElement;
}) {
  const intl = useIntl();
  const viewOnly = useViewOnly();
  const name = label ?? intl.formatMessage(messages.audienceOptional);

  return (
    <OptionRow label={name} help={help} unsaved={unsaved}>
      <OptionSelect
        label={name}
        value={value || EVERYONE}
        options={[
          {
            value: EVERYONE,
            label: intl.formatMessage(messages.audienceEveryone),
            icon: <GlobeIcon />,
          },
          ...audiences.map((audience) => ({
            value: audience.id,
            label: audience.name,
            icon: <MembersIcon />,
          })),
        ]}
        onValueChange={(next) => onChange(next === EVERYONE ? "" : next)}
      />
      {value ? (
        <Button variant="ghost" size="sm" render={renderAudienceLink(value)}>
          <FormattedMessage {...(viewOnly ? messages.viewAudience : messages.editAudience)} />
        </Button>
      ) : null}
    </OptionRow>
  );
}
