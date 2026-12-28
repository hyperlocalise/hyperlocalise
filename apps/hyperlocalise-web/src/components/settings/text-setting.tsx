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
import {
  type HTMLInputAutoCompleteAttribute,
  type KeyboardEvent,
  type ReactNode,
  useEffect,
  useRef,
} from "react";
import { isComposing } from "@ui-sdk/core";
import { CheckIcon, XIcon } from "@phosphor-icons/react";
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
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Text } from "@/components/ui/typography";
import { Shortcut } from "@/components/ui/shortcuts/shortcut";
import { VisuallyHidden } from "@/components/ui/visually-hidden";

import { SettingsItem } from "./settings-item";
import { textSettingMessages as messages } from "./text-setting.messages";
import type { TextSettingState } from "./use-text-setting";

type TextKind = "text" | "code" | "number";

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
  textKind = "text",
  autoComplete = "off",
  placeholder,
  maxLength,
  unit,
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
  /**
   * `code` keeps a phone from correcting it and from starting it with a capital. `number` opens a
   * phone's number keys, and the field is as wide as a few digits need.
   */
  textKind?: TextKind;
  /** What a browser may fill in, such as `given-name` for people's own name. */
  autoComplete?: HTMLInputAutoCompleteAttribute;
  placeholder?: string;
  maxLength?: number;
  /** After the text, such as "%". */
  unit?: ReactNode;
  /** Before the field, such as the button that changes a project's icon. */
  icon?: ReactNode;
  /** Something else that went wrong in this row, such as an icon that couldn't be saved. */
  note?: ReactNode;
  /** Shows the text without a field. `locked` adds a padlock, where a `LockedNote` says why. */
  viewOnly?: "plain" | "locked";
}) {
  const errorId = `${id}-error`;
  const control = multiline ? "below" : textKind === "number" ? "select" : "field";
  const hasNote = Boolean(setting.error || setting.failure || note);

  if (viewOnly) {
    return (
      <SettingsItem
        control={control}
        label={label}
        description={description}
        done={viewOnly === "locked" ? <LockedIcon kind="viewOnly" size="sm" /> : null}
        note={note}
      >
        {icon}
        <Text size="small" weight="medium" wrapStyle="pretty">
          {setting.value ? (
            <>
              {setting.value}
              {unit}
            </>
          ) : (
            <NoValue />
          )}
        </Text>
      </SettingsItem>
    );
  }

  return (
    <SettingsItem
      control={control}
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
      <TextSettingField
        id={id}
        label={label}
        setting={setting}
        multiline={multiline}
        font={font}
        textKind={textKind}
        autoComplete={autoComplete}
        placeholder={placeholder}
        maxLength={maxLength}
        unit={unit}
        errorId={errorId}
      />
    </SettingsItem>
  );
}

/**
 * The field of a `TextSetting` on its own, for text that isn't a row of settings, such as the label
 * of an item in a list. Show the setting's `error`, `failure` and `done` beside it.
 */
export function TextSettingField({
  id,
  label,
  hasLabel = true,
  setting,
  multiline = false,
  font,
  textKind = "text",
  autoComplete = "off",
  placeholder,
  maxLength,
  unit,
  errorId,
  describedBy,
}: {
  id?: string;
  /** The name of the setting, for the buttons, and for the field without a label of its own. */
  label: string;
  /** Off when no `label` on the page names the field. */
  hasLabel?: boolean;
  setting: TextSettingState;
  multiline?: boolean;
  font?: "mono";
  textKind?: TextKind;
  autoComplete?: HTMLInputAutoCompleteAttribute;
  placeholder?: string;
  maxLength?: number;
  /** After the text, such as "%". Not in a field of several lines. */
  unit?: ReactNode;
  /** The element that shows `setting.error`. */
  errorId?: string;
  /** The element that explains the field. */
  describedBy?: string;
}) {
  const fieldRef = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
  const leaveAfterPress = useLeaveAfterPress(setting.leave);

  const fieldProps = {
    ref: fieldRef,
    id,
    value: setting.value,
    placeholder,
    maxLength,
    font,
    // Not disabled, which would take the keyboard out of the field while it saves.
    readOnly: setting.isSaving,
    autoComplete,
    ...(textKind === "code" && {
      autoCapitalize: "none",
      autoCorrect: "off",
      spellCheck: false,
    }),
    ...(textKind === "number" && { inputMode: "numeric" as const }),
    "aria-invalid": setting.error ? true : undefined,
    "aria-label": hasLabel ? undefined : label,
    "aria-describedby":
      [describedBy, setting.error ? errorId : null].filter(Boolean).join(" ") || undefined,
    onChange: (event: { target: { value: string } }) => setting.change(event.target.value),
    onKeyDown: (event: KeyboardEvent<HTMLElement>) => {
      if (isComposing(event)) return;
      if (event.key === "Enter" && (!multiline || event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        if (setting.save()) closeTouchKeyboard(fieldRef.current);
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
    <TextSettingActions
      label={label}
      setting={setting}
      look="icons"
      multiline={multiline}
      onDone={(isRight) => {
        fieldRef.current?.focus();
        if (isRight) closeTouchKeyboard(fieldRef.current);
      }}
    />
  ) : null;

  return (
    <InputGroup
      width={textKind === "number" ? "small" : "full"}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) leaveAfterPress();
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
          <InputGroupInput {...fieldProps} enterKeyHint="done" />
          {unit || actions ? (
            <InputGroupAddon align="inline-end">
              {unit}
              {actions}
            </InputGroupAddon>
          ) : null}
        </>
      )}
    </InputGroup>
  );
}

/**
 * Cancel and Save of one text. Icons inside a field, where the text needs the room, and words under
 * an editor that `TextSetting` doesn't have, such as Markdown.
 */
export function TextSettingActions({
  label,
  setting,
  look = "words",
  multiline = false,
  onDone,
}: {
  /** The name of the setting, for screen readers. */
  label: string;
  setting: TextSettingState;
  look?: "icons" | "words";
  /** For the keys in the tooltips of the icons: Enter starts a new line in such a field. */
  multiline?: boolean;
  /** Puts the keyboard back in the field, as the buttons go away. False for a wrong text. */
  onDone: (isRight: boolean) => void;
}) {
  const cancel = () => {
    setting.cancel();
    onDone(true);
  };
  const save = () => {
    onDone(setting.save());
  };
  const values = {
    label,
    hidden: (chunks: ReactNode) => <VisuallyHidden>{chunks}</VisuallyHidden>,
  };

  if (look === "words") {
    return (
      <>
        <InputGroupButton size="sm" disabled={setting.isSaving} onClick={cancel}>
          <FormattedMessage {...messages.cancel} values={values} />
        </InputGroupButton>
        <InputGroupButton size="sm" variant="default" pending={setting.isSaving} onClick={save}>
          <FormattedMessage {...messages.save} values={values} />
        </InputGroupButton>
      </>
    );
  }

  return (
    <>
      <Tooltip>
        <TooltipTrigger
          render={
            <InputGroupButton size="icon-compact" disabled={setting.isSaving} onClick={cancel}>
              <XIcon aria-hidden />
              <VisuallyHidden>
                <FormattedMessage {...messages.cancel} values={{ label, hidden: plain }} />
              </VisuallyHidden>
            </InputGroupButton>
          }
        />
        <TooltipContent>
          <FormattedMessage {...messages.cancelTooltip} />
          {multiline ? null : <Shortcut keys="escape" />}
        </TooltipContent>
      </Tooltip>
      <Tooltip>
        <TooltipTrigger
          render={
            <InputGroupButton
              size="icon-compact"
              variant="default"
              pending={setting.isSaving}
              onClick={save}
            >
              <CheckIcon aria-hidden weight="bold" />
              <VisuallyHidden>
                <FormattedMessage {...messages.save} values={{ label, hidden: plain }} />
              </VisuallyHidden>
            </InputGroupButton>
          }
        />
        <TooltipContent>
          <FormattedMessage {...messages.saveTooltip} />
          <Shortcut keys={multiline ? "mod+enter" : "enter"} />
        </TooltipContent>
      </Tooltip>
    </>
  );
}

function plain(chunks: ReactNode) {
  return <>{chunks}</>;
}

/** On a phone the keyboard covers half of the page, so it closes once the text is right. */
function closeTouchKeyboard(field: HTMLElement | null) {
  if (window.matchMedia("(pointer: coarse)").matches) field?.blur();
}

/**
 * Leaving the field can add a message, which moves the rows below. People often leave it by
 * pressing something in those rows, so the message waits until that press has landed.
 */
function useLeaveAfterPress(leave: () => void) {
  const latestLeave = useRef(leave);
  const isPressed = useRef(false);
  const isLeaving = useRef(false);

  useEffect(() => {
    latestLeave.current = leave;
  });

  useEffect(() => {
    let timer: number | undefined;
    const onPress = () => {
      isPressed.current = true;
    };
    const onRelease = () => {
      isPressed.current = false;
      if (!isLeaving.current) return;
      isLeaving.current = false;
      // The click comes right after the release.
      timer = window.setTimeout(() => latestLeave.current());
    };
    document.addEventListener("pointerdown", onPress, true);
    document.addEventListener("pointerup", onRelease, true);
    document.addEventListener("pointercancel", onRelease, true);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("pointerdown", onPress, true);
      document.removeEventListener("pointerup", onRelease, true);
      document.removeEventListener("pointercancel", onRelease, true);
    };
  }, []);

  return () => {
    if (isPressed.current) isLeaving.current = true;
    else latestLeave.current();
  };
}
