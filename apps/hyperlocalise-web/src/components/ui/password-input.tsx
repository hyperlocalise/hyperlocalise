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
import { useState, type ComponentProps, type ReactNode } from "react";
import { EyeIcon, EyeSlashIcon } from "@phosphor-icons/react";

import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group";
import type { FieldControlSize } from "@/components/ui/control-size";

type PasswordInputProps = Omit<ComponentProps<typeof InputGroupInput>, "type"> & {
  showLabel: string;
  hideLabel: string;
  size?: FieldControlSize;
  /** Before the text, such as a key. */
  icon?: ReactNode;
};

/**
 * A field for a secret, with a button that shows it. The text is hidden again once the form empties the field, for example
 * after saving.
 */
export function PasswordInput({
  showLabel,
  hideLabel,
  disabled,
  size,
  icon,
  value,
  ...props
}: PasswordInputProps) {
  const [visible, setVisible] = useState(false);
  const [previousValue, setPreviousValue] = useState(value);
  if (value !== previousValue) {
    setPreviousValue(value);
    if (value === "") setVisible(false);
  }

  return (
    <InputGroup
      size={size}
      // The whole field fades at once, so an empty one also looks disabled.
      className={disabled ? "opacity-50 [&_:disabled]:opacity-100" : undefined}
    >
      {icon ? <InputGroupAddon>{icon}</InputGroupAddon> : null}
      <InputGroupInput
        {...props}
        value={value}
        disabled={disabled}
        type={visible ? "text" : "password"}
      />
      <InputGroupAddon align="inline-end">
        <InputGroupButton
          size="icon-xs"
          variant="quiet"
          disabled={disabled}
          aria-label={visible ? hideLabel : showLabel}
          onClick={() => setVisible((current) => !current)}
        >
          {visible ? <EyeSlashIcon aria-hidden /> : <EyeIcon aria-hidden />}
        </InputGroupButton>
      </InputGroupAddon>
    </InputGroup>
  );
}
