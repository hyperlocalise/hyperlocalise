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
import { ProviderLogo } from "./provider-logo";
import { useState } from "react";
import { useIntl } from "react-intl";
import { useQuery } from "@tanstack/react-query";
import { PlusCircleIcon } from "@phosphor-icons/react";
import { apiClient } from "@/lib/api-client-instance";
import {
  SelectPicker,
  SelectPickerContent,
  SelectPickerTrigger,
  SelectPickerGroup,
  SelectPickerLabel,
  SelectPickerItem,
} from "@/components/ui/select-picker";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { formatModelName } from "@/lib/models/format-model-name";
import { llmProviderContentEditoralog as catalog } from "@/lib/providers/shared/catalog";
import {
  managedModels,
  choiceKey,
  type ModelChoice,
} from "@/lib/providers/shared/model-preferences";
import { modelMessages as m } from "./model-picker.messages";
import { ProviderDialog } from "./provider-dialog";

export function useModelSettings(organizationSlug: string, enabled = true) {
  return useQuery({
    queryKey: ["provider-credential", organizationSlug, "models"],
    enabled,
    queryFn: async () => {
      const res = await apiClient.api.orgs[":organizationSlug"]["provider-credential"].models.$get({
        param: { organizationSlug },
      });
      if (!res.ok) throw new Error("model_settings_unavailable");
      return (await res.json()).models;
    },
  });
}
export type ModelSettings = NonNullable<ReturnType<typeof useModelSettings>["data"]>;

export function ModelPicker({
  settings,
  organizationSlug,
  label,
  value,
  onChange,
  disabled,
  open: controlledOpen,
  onOpenChange,
  job = false,
}: {
  settings: ModelSettings;
  organizationSlug: string;
  label: string;
  value: ModelChoice | null;
  onChange: (choice: ModelChoice | null) => void;
  disabled?: boolean;
  job?: boolean;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const { formatMessage: t } = useIntl();
  const [localOpen, setLocalOpen] = useState(false);
  const open = controlledOpen ?? localOpen;
  const setOpen = onOpenChange ?? setLocalOpen;
  const [connecting, setConnecting] = useState(false);
  const current = value ?? settings.preferences.translation;
  const groups = [
    {
      key: "managed",
      label: t(m.managedHeading),
      items: managedModels.map((item) => ({ ...item, source: "managed" as const })),
    },
    ...settings.connections.map(({ provider, maskedApiKeySuffix }) => ({
      key: provider,
      label:
        t(m.ownHeading, { provider: catalog[provider].label }) +
        (maskedApiKeySuffix ? " · " + maskedApiKeySuffix : ""),
      items: catalog[provider].models.map((id) => ({ id, provider, source: "byok" as const })),
    })),
  ];
  const options = groups.flatMap<ModelChoice>((group) => group.items);
  const name = formatModelName(current.id);
  const source = t(current.source === "byok" ? m.yourKey : m.managed);
  return (
    <>
      <SelectPicker
        open={open}
        onOpenChange={setOpen}
        disabled={disabled}
        value={value ? choiceKey(value) : "inherit"}
        onValueChange={(key) => {
          if (job && key === "inherit") onChange(null);
          else {
            const next = options.find((item) => choiceKey(item) === key);
            if (next) onChange(next);
          }
        }}
      >
        <SelectPickerTrigger
          leading={<ProviderLogo provider={current.provider} />}
          aria-label={[label, name, source].join(", ")}
          trailing={source}
          className="h-[38px] w-full max-w-full sm:w-74"
        >
          {name}
        </SelectPickerTrigger>
        <SelectPickerContent
          searchPlaceholder={t(m.search)}
          empty={t(m.empty)}
          footer={
            settings.canManage ? (
              <Button
                type="button"
                variant="ghost"
                width="full"
                align="start"
                className="text-primary"
                onClick={() => {
                  setOpen(false);
                  setConnecting(true);
                }}
              >
                <PlusCircleIcon />
                {t(m.connectProvider)}
              </Button>
            ) : null
          }
        >
          {job && (
            <SelectPickerItem
              value="inherit"
              label={t(m.inherit)}
              trailing={formatModelName(settings.preferences.translation.id)}
            >
              {t(m.inherit)}
            </SelectPickerItem>
          )}
          {groups.map((group) => (
            <SelectPickerGroup key={group.key}>
              <SelectPickerLabel>{group.label}</SelectPickerLabel>
              {group.items.map((item) => (
                <SelectPickerItem
                  leading={<ProviderLogo provider={item.provider} />}
                  key={choiceKey(item)}
                  value={choiceKey(item)}
                  label={formatModelName(item.id)}
                >
                  {formatModelName(item.id)}
                </SelectPickerItem>
              ))}
            </SelectPickerGroup>
          ))}
        </SelectPickerContent>
      </SelectPicker>
      {connecting && (
        <ProviderDialog
          settings={settings}
          organizationSlug={organizationSlug}
          onClose={(choose) => {
            setConnecting(false);
            if (choose) setOpen(true);
          }}
        />
      )}
    </>
  );
}

export function JobModelField({
  organizationSlug,
  value,
  onChange,
  disabled,
}: {
  organizationSlug: string;
  value: ModelChoice | null;
  onChange: (choice: ModelChoice | null) => void;
  disabled: boolean;
}) {
  const { formatMessage: t } = useIntl();
  const query = useModelSettings(organizationSlug);
  if (query.isLoading) return <Skeleton height={14} width="full" />;
  if (!query.data)
    return (
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        {t(m.unavailable)}
        <Button type="button" variant="ghost" onClick={() => void query.refetch()}>
          {t(m.retry)}
        </Button>
      </div>
    );
  const settings = query.data;
  const missing =
    value?.source === "byok" && !settings.connections.some((k) => k.provider === value.provider);
  return (
    <div className="flex flex-col gap-2 px-1.5">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <span className="text-sm font-medium">{t(m.job)}</span>
        <ModelPicker
          settings={settings}
          job
          organizationSlug={organizationSlug}
          label={t(m.job)}
          value={value}
          onChange={onChange}
          disabled={disabled}
        />
      </div>
      <p className={missing ? "text-sm text-destructive" : "text-sm text-muted-foreground"}>
        {missing
          ? t(m.missing)
          : !value
            ? t(m.inherited)
            : t(value.source === "managed" ? m.override : m.ownOverride, {
                model: formatModelName(settings.preferences.translation.id),
                provider: catalog[value.provider].label,
              })}
      </p>
    </div>
  );
}
