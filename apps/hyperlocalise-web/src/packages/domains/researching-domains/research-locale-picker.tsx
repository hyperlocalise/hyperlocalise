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
import { useId } from "react";
import { FormattedMessage } from "react-intl";

import { Button } from "@/components/ui/button";
import { Field, FieldLabel } from "@/components/ui/field";
import { Row } from "@/components/ui/layout/row";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Text } from "@/components/ui/typography";

import { researchLocalePickerMessages as messages } from "./research-locale-picker.messages";

/** Picks the country and language that every research page of a domain is about. */
export function ResearchLocalePicker({
  locales,
  localeId,
  onLocaleChange,
  onEditLocales,
}: {
  locales: readonly { id: string; label: string }[];
  localeId: string;
  onLocaleChange: (localeId: string) => void;
  /** Left out for people who may not change the domain's locales. */
  onEditLocales?: () => void;
}) {
  const selectId = useId();
  return (
    <Row spacing="1.5u" alignY="end" wrap="wrap" constrainChildren={false} width="auto">
      <Field width="lg">
        <FieldLabel htmlFor={selectId}>
          <FormattedMessage {...messages.localeLabel} />
        </FieldLabel>
        <Select
          value={localeId}
          items={locales.map((locale) => ({ value: locale.id, label: locale.label }))}
          onValueChange={(value) => {
            if (value) onLocaleChange(value);
          }}
        >
          <SelectTrigger id={selectId} width="full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              {locales.map((locale) => (
                <SelectItem key={locale.id} value={locale.id} label={locale.label}>
                  {locale.label}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
      </Field>
      {onEditLocales ? (
        <Button type="button" size="sm" variant="outline" onClick={onEditLocales}>
          <FormattedMessage {...messages.editLocales} />
        </Button>
      ) : null}
      <Text size="small" tone="subtle">
        <FormattedMessage {...messages.localeScope} />
      </Text>
    </Row>
  );
}
