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
import { useState, type ComponentProps } from "react";
import { useIntl } from "react-intl";

import { formatModelName } from "@/lib/models/format-model-name";
import { llmProviderContentEditoralog as catalog } from "@/lib/providers/shared/catalog";
import {
  choiceKey,
  choiceProviderLabel,
  managedModels,
  ownKeyMachineTranslationChoice,
  type MachineTranslationChoice,
  type ModelChoice,
} from "@/lib/providers/shared/model-preferences";
import {
  ModelPicker,
  type ModelGroup,
  type ModelOption,
} from "@/packages/ai/choosing-models/model-picker";

import { engineNote } from "./engine-note";
import { modelMessages as m } from "./model-picker.messages";
import type { ModelSettings } from "./use-model-settings";
import { WorkspaceProviderDialog } from "./workspace-provider-dialog";

function toOption(choice: ModelChoice): ModelOption {
  return {
    key: choiceKey(choice),
    name: formatModelName(choice.id),
    provider: choice.provider,
    source: choice.source,
  };
}

/** The model picker with the models this workspace can use. */
export function WorkspaceModelPicker({
  settings,
  organizationSlug,
  label,
  value,
  onChange,
  variant,
  showCaret,
  disabled,
  open: controlledOpen,
  onOpenChange,
  job = false,
  machineTranslation = job,
}: {
  settings: ModelSettings;
  organizationSlug: string;
  label: string;
  value: ModelChoice | null;
  onChange: (choice: ModelChoice | null) => void;
  variant?: ComponentProps<typeof ModelPicker>["variant"];
  showCaret?: boolean;
  disabled?: boolean;
  /** Offers the workspace's translation default, which is null as a value. */
  job?: boolean;
  /** Lists the workspace's machine translation engines too. Only translation can use one. */
  machineTranslation?: boolean;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const { formatMessage: t } = useIntl();
  const [localOpen, setLocalOpen] = useState(false);
  const open = controlledOpen ?? localOpen;
  const setOpen = onOpenChange ?? setLocalOpen;
  const [connecting, setConnecting] = useState(false);
  const translationDefault = settings.preferences.translation;
  const engines = machineTranslation ? settings.machineTranslationEngines : [];
  const managed: ModelChoice[] = managedModels.map((item) => ({ ...item, source: "managed" }));
  const machine: MachineTranslationChoice[] = engines.map((engine) => ({
    ...engine,
    source: "managed",
  }));
  const ownEngines = (machineTranslation ? settings.engineConnections : []).map(
    ({ provider, maskedApiKeySuffix }) => ({
      maskedApiKeySuffix,
      choice: ownKeyMachineTranslationChoice(provider),
    }),
  );
  const ownLabel = (provider: ModelChoice["provider"], suffix?: string) =>
    t(m.ownHeading, { provider: choiceProviderLabel(provider) }) + (suffix ? " · " + suffix : "");
  const own = settings.connections.map(({ provider, maskedApiKeySuffix }) => ({
    provider,
    maskedApiKeySuffix,
    choices: catalog[provider].models.map((id): ModelChoice => ({ id, provider, source: "byok" })),
  }));
  const choices = [
    ...managed,
    ...machine,
    ...own.flatMap((group) => group.choices),
    ...ownEngines.map((engine) => engine.choice),
  ];
  const groups: ModelGroup[] = [
    { key: "managed", label: t(m.managedHeading), models: managed.map(toOption) },
    ...(machine.length > 0
      ? [
          {
            key: "machine-translation",
            label: t(m.machineTranslationHeading),
            models: machine.map(toOption),
            note: engineNote(t, machine),
          },
        ]
      : []),
    ...own.map((group) => ({
      key: group.provider,
      label: ownLabel(group.provider, group.maskedApiKeySuffix),
      models: group.choices.map(toOption),
    })),
    ...ownEngines.map(({ choice, maskedApiKeySuffix }) => ({
      key: choice.provider,
      label: ownLabel(choice.provider, maskedApiKeySuffix),
      models: [toOption(choice)],
      note: engineNote(t, [choice]),
    })),
  ];
  return (
    <>
      <ModelPicker
        label={label}
        value={toOption(value ?? translationDefault)}
        groups={groups}
        defaultOption={
          job
            ? {
                label: t(m.inherit),
                modelName: formatModelName(translationDefault.id),
                selected: value === null,
              }
            : undefined
        }
        onChange={(key) => {
          if (key === null) {
            onChange(null);
            return;
          }
          const next = choices.find((choice) => choiceKey(choice) === key);
          if (next) onChange(next);
        }}
        onConnectProvider={settings.canManage ? () => setConnecting(true) : undefined}
        variant={variant}
        showCaret={showCaret}
        disabled={disabled}
        open={open}
        onOpenChange={setOpen}
      />
      {connecting ? (
        <WorkspaceProviderDialog
          settings={settings}
          machineTranslation={machineTranslation}
          organizationSlug={organizationSlug}
          onClose={(chooseModel) => {
            setConnecting(false);
            if (chooseModel) setOpen(true);
          }}
        />
      ) : null}
    </>
  );
}
