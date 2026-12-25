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
"use client";

import { useId, useState } from "react";
import { EyeIcon, EyeSlashIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Row } from "@/components/ui/layout/row";

/** The token of a content system, which people can show while they paste it. */
export function TokenField({
  label,
  description,
  placeholder,
  showLabel,
  hideLabel,
  value,
  disabled,
  onValueChange,
}: {
  label: MessageDescriptor;
  description: MessageDescriptor;
  placeholder?: MessageDescriptor;
  showLabel: MessageDescriptor;
  hideLabel: MessageDescriptor;
  value: string;
  disabled: boolean;
  onValueChange: (token: string) => void;
}) {
  const intl = useIntl();
  const id = useId();
  const [isShown, setIsShown] = useState(false);
  return (
    <Field>
      <FieldLabel htmlFor={id}>
        <FormattedMessage {...label} />
      </FieldLabel>
      <FieldDescription>
        <FormattedMessage {...description} />
      </FieldDescription>
      <Row spacing="1u" width="auto">
        <Input
          id={id}
          type={isShown ? "text" : "password"}
          value={value}
          disabled={disabled}
          autoComplete="off"
          onChange={(event) => onValueChange(event.currentTarget.value)}
          placeholder={placeholder ? intl.formatMessage(placeholder) : undefined}
        />
        <Button
          type="button"
          variant="outline"
          size="icon"
          disabled={disabled}
          aria-label={intl.formatMessage(isShown ? hideLabel : showLabel)}
          onClick={() => setIsShown((current) => !current)}
        >
          {isShown ? <EyeSlashIcon /> : <EyeIcon />}
        </Button>
      </Row>
    </Field>
  );
}
