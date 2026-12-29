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
import { PlusCircleIcon } from "@phosphor-icons/react";
import { useId, useState } from "react";
import { useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
} from "@/components/ui/select";
import { Text } from "@/components/ui/typography";
import { useViewOnly, ViewOnlyValue } from "@/components/ui/view-only-fields";

import { modelPickerMessages as m } from "./model-picker.messages";
import { ProviderLogo, type ModelProvider } from "./provider-logo";

export type ModelOption = {
  /** Tells the option apart from the same model paid for in another way. */
  key: string;
  name: string;
  provider: ModelProvider;
  /** Who pays: "managed" is the workspace's credits, "byok" its own key with the provider. */
  source: "managed" | "byok";
};

export type ModelGroup = {
  key: string;
  label: string;
  models: ModelOption[];
  /** Shown under the group, and read out with each of its models. */
  note?: string;
};

const DEFAULT_KEY = "default";
const SEPARATOR = " · ";

/** Picks the model a task runs on. Inside `ViewOnlyFields` it is the model's name, and who pays. */
export function ModelPicker({
  label,
  value,
  groups,
  defaultOption,
  onChange,
  onConnectProvider,
  variant = "field",
  showCaret = false,
  disabled,
  open: controlledOpen,
  onOpenChange,
}: {
  label: string;
  /** The model in use, also when it comes from the default. */
  value: ModelOption;
  groups: ModelGroup[];
  /** Adds an option that follows a default set elsewhere. */
  defaultOption?: { label: string; modelName: string; selected: boolean };
  /** Gets the key of the picked model, or null for the default. */
  onChange: (key: string | null) => void;
  /** Adds a button to connect a provider. Leave it out for people who can't. */
  onConnectProvider?: () => void;
  /** `pill` stands between the `PropertyPill`s of a dialog. */
  variant?: "field" | "pill";
  /** For a `pill` in an `OptionRow`. */
  showCaret?: boolean;
  disabled?: boolean;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const { formatMessage: t } = useIntl();
  const viewOnly = useViewOnly();
  const [localOpen, setLocalOpen] = useState(false);
  const open = controlledOpen ?? localOpen;
  const setOpen = onOpenChange ?? setLocalOpen;
  const noteId = useId();
  const source = t(value.source === "byok" ? m.yourKey : m.managed);
  if (viewOnly) {
    const model = (
      <ViewOnlyValue label={label} icon={<ProviderLogo provider={value.provider} />}>
        {value.name}
        <Text tagName="span" size="inherit" tone="subtle">
          {SEPARATOR}
          {source}
        </Text>
      </ViewOnlyValue>
    );
    // In a column of pills it starts where their text does.
    return variant === "pill" ? (
      <Box display="flex" alignY="center" paddingX="1u">
        {model}
      </Box>
    ) : (
      model
    );
  }
  return (
    <Select
      open={open}
      onOpenChange={setOpen}
      disabled={disabled}
      value={defaultOption?.selected ? DEFAULT_KEY : value.key}
      onValueChange={(key) => {
        if (key) onChange(defaultOption && key === DEFAULT_KEY ? null : key);
      }}
    >
      <SelectTrigger
        leading={<ProviderLogo provider={value.provider} />}
        aria-label={[label, value.name, source].join(", ")}
        {...(variant === "pill"
          ? { variant: "pill", size: "compact", textSize: "small", showIcon: showCaret }
          : { trailing: source, width: "lg" })}
      >
        {value.name}
      </SelectTrigger>
      <SelectContent
        width="wide"
        align={variant === "pill" ? "start" : "end"}
        searchPlaceholder={t(m.search)}
        empty={t(m.empty)}
        footer={
          onConnectProvider ? (
            <Button
              type="button"
              variant="ghost"
              width="full"
              align="start"
              tone="primary"
              onClick={() => {
                setOpen(false);
                onConnectProvider();
              }}
            >
              <PlusCircleIcon />
              {t(m.connectProvider)}
            </Button>
          ) : null
        }
      >
        {defaultOption ? (
          <SelectItem
            value={DEFAULT_KEY}
            label={defaultOption.label}
            trailing={defaultOption.modelName}
          >
            {defaultOption.label}
          </SelectItem>
        ) : null}
        {groups.map((group) => (
          <SelectGroup key={group.key}>
            <SelectLabel>{group.label}</SelectLabel>
            {group.models.map((model) => (
              <SelectItem
                leading={<ProviderLogo provider={model.provider} />}
                key={model.key}
                value={model.key}
                label={model.name}
                aria-describedby={group.note ? `${noteId}-${group.key}` : undefined}
              >
                {model.name}
              </SelectItem>
            ))}
            {group.note ? (
              <Box id={`${noteId}-${group.key}`} paddingX="1.5u" paddingBottom="1u">
                <Text size="xsmall" tone="subtle">
                  {group.note}
                </Text>
              </Box>
            ) : null}
          </SelectGroup>
        ))}
      </SelectContent>
    </Select>
  );
}
