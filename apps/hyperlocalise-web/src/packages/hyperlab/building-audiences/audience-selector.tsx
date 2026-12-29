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
import type { ReactElement } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Row } from "@/components/ui/layout/row";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useViewOnly } from "@/components/ui/view-only-fields";

import { audienceSelectorMessages as messages } from "./audience-selector.messages";

export function HyperlabAudienceSelector({
  audiences,
  value,
  onChange,
  hint,
  unsaved,
  renderAudienceLink,
}: {
  audiences: readonly { id: string; name: string }[];
  value: string;
  onChange: (next: string) => void;
  hint?: string;
  /** Changed on a page that isn't saved yet. */
  unsaved?: boolean;
  /** A link without content, to the chosen audience. */
  renderAudienceLink: (audienceId: string) => ReactElement;
}) {
  const intl = useIntl();
  const viewOnly = useViewOnly();
  const items = [
    { value: "none", label: intl.formatMessage(messages.audienceEveryone) },
    ...audiences.map((audience) => ({ value: audience.id, label: audience.name })),
  ];

  return (
    <Field>
      <FieldLabel unsaved={unsaved}>
        <FormattedMessage {...messages.audienceOptional} />
      </FieldLabel>
      <Row spacing="1u" alignY="center">
        <Select
          value={value || "none"}
          items={items}
          onValueChange={(next) => onChange(next === "none" || !next ? "" : next)}
        >
          <SelectTrigger width="xl">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              {items.map((item) => (
                <SelectItem key={item.value} value={item.value} label={item.label}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
        {value ? (
          <Button variant="outline" size="sm" render={renderAudienceLink(value)}>
            <FormattedMessage {...(viewOnly ? messages.viewAudience : messages.editAudience)} />
          </Button>
        ) : null}
      </Row>
      {hint ? <FieldDescription>{hint}</FieldDescription> : null}
    </Field>
  );
}
