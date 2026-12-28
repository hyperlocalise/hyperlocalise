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
import { useRef, type KeyboardEvent, type ReactNode } from "react";
import { isComposing } from "@ui-sdk/core";
import { FormattedMessage } from "react-intl";

import { FieldError } from "@/components/ui/field";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
  InputGroupTextarea,
} from "@/components/ui/input-group";
import { Box } from "@/components/ui/layout/box";
import { Rows } from "@/components/ui/layout/rows";
import { LockedIcon } from "@/components/ui/locked";
import { NoValue } from "@/components/ui/no-value";
import { Text } from "@/components/ui/typography";
import { VisuallyHidden } from "@/components/ui/visually-hidden";

import { SettingsItem } from "./settings-item";
import { textSettingMessages as messages } from "./text-setting.messages";
import type { TextSettingState } from "./use-text-setting";

/**
 * A setting that is text, on a page where every setting saves by itself. The field is always open.
 * Once the text changes it gets Cancel and Save inside it: Enter saves, and Escape puts the saved
 * text back. In a field of several lines Enter starts a new line, so there Ctrl or Command with
 * Enter saves.
 *
 * Its state comes from `useTextSetting`. For a form that saves everything at once, use `Field`.
 */
export function TextSetting({
  id,
  label,
  description,
  setting,
  multiline = false,
  font,
  icon,
  note,
  viewOnly,
}: {
  id: string;
  label: string;
  description?: ReactNode;
  setting: TextSettingState;
  multiline?: boolean;
  /** `mono` for a code or an address. */
  font?: "mono";
  /** Before the field, such as the button that changes a project's icon. */
  icon?: ReactNode;
  /** Something else that went wrong in this row, such as an icon that couldn't be saved. */
  note?: ReactNode;
  /** Shows the text without a field. `locked` adds a padlock, where a `LockedNote` says why. */
  viewOnly?: "plain" | "locked";
}) {
  const fieldRef = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
  const errorId = `${id}-error`;
  const hasNote = Boolean(setting.error || setting.failure || note);

  if (viewOnly) {
    return (
      <SettingsItem
        control={multiline ? "below" : "field"}
        label={label}
        description={description}
        done={viewOnly === "locked" ? <LockedIcon kind="viewOnly" size="sm" /> : null}
        note={note}
      >
        {icon}
        <Text size="small" weight="medium" wrapStyle="pretty">
          {setting.value || <NoValue />}
        </Text>
      </SettingsItem>
    );
  }

  const fieldProps = {
    ref: fieldRef,
    id,
    value: setting.value,
    // Not disabled, which would take the keyboard out of the field while it saves.
    readOnly: setting.isSaving,
    "aria-invalid": setting.error ? true : undefined,
    "aria-describedby": setting.error ? errorId : undefined,
    onChange: (event: { target: { value: string } }) => setting.change(event.target.value),
    onKeyDown: (event: KeyboardEvent<HTMLElement>) => {
      if (isComposing(event)) return;
      if (event.key === "Enter" && (!multiline || event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        setting.save();
      }
      // Several lines are too much to lose to one key.
      if (event.key === "Escape" && !multiline && setting.isDirty && !setting.isSaving) {
        event.preventDefault();
        event.stopPropagation();
        setting.cancel();
      }
    },
  };

  const actions = setting.isDirty ? (
    <TextSettingActions label={label} setting={setting} onDone={() => fieldRef.current?.focus()} />
  ) : null;

  return (
    <SettingsItem
      control={multiline ? "below" : "field"}
      htmlFor={id}
      label={label}
      description={description}
      done={setting.done}
      note={
        hasNote ? (
          <Rows spacing="1u">
            <FieldError id={errorId}>{setting.error}</FieldError>
            {setting.failure}
            {note}
          </Rows>
        ) : null
      }
    >
      {icon}
      <InputGroup
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) setting.leave();
        }}
      >
        {multiline ? (
          <>
            <InputGroupTextarea {...fieldProps} />
            {/* Always there, so that the rows below stay in place when the buttons appear. */}
            <InputGroupAddon align="block-end" keepsRoom>
              <Box display="flex" width="full" alignX="end" alignY="center" spacing="0.5u">
                {actions}
              </Box>
            </InputGroupAddon>
          </>
        ) : (
          <>
            <InputGroupInput {...fieldProps} font={font} />
            {actions ? <InputGroupAddon align="inline-end">{actions}</InputGroupAddon> : null}
          </>
        )}
      </InputGroup>
    </SettingsItem>
  );
}

/** Cancel and Save of one text, for an editor that `TextSetting` doesn't have, such as Markdown. */
export function TextSettingActions({
  label,
  setting,
  size = "xs",
  onDone,
}: {
  /** The name of the setting, for screen readers. */
  label: string;
  setting: TextSettingState;
  /** `sm` for buttons under an editor, not inside a field. */
  size?: "xs" | "sm";
  /** Puts the keyboard back in the field, as the buttons go away. */
  onDone: () => void;
}) {
  const values = {
    label,
    hidden: (chunks: ReactNode) => <VisuallyHidden>{chunks}</VisuallyHidden>,
  };
  return (
    <>
      <InputGroupButton
        size={size}
        disabled={setting.isSaving}
        onClick={() => {
          setting.cancel();
          onDone();
        }}
      >
        <FormattedMessage {...messages.cancel} values={values} />
      </InputGroupButton>
      <InputGroupButton
        size={size}
        variant="default"
        pending={setting.isSaving}
        onClick={() => {
          setting.save();
          onDone();
        }}
      >
        <FormattedMessage {...messages.save} values={values} />
      </InputGroupButton>
    </>
  );
}
