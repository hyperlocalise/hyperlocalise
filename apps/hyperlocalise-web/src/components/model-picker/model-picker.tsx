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
import { useId, useState } from "react";
import { useIntl } from "react-intl";
import { useQuery } from "@tanstack/react-query";
import { PlusCircleIcon } from "@phosphor-icons/react";
import { apiClient } from "@/lib/api-client-instance";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";
import {
  Select,
  SelectContent,
  SelectTrigger,
  SelectGroup,
  SelectLabel,
  SelectItem,
} from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { formatModelName } from "@/lib/models/format-model-name";
import { llmProviderContentEditoralog as catalog } from "@/lib/providers/shared/catalog";
import {
  managedModels,
  choiceKey,
  isMachineTranslationChoice,
  choiceProviderLabel,
  type ModelChoice,
} from "@/lib/providers/shared/model-preferences";
import { modelMessages as m } from "./model-picker.messages";
import { engineNote } from "./engine-note";
import {
  MachineTranslationEstimate,
  type MachineTranslationEstimateJob,
} from "./machine-translation-estimate";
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
  machineTranslation = job,
}: {
  settings: ModelSettings;
  organizationSlug: string;
  label: string;
  value: ModelChoice | null;
  onChange: (choice: ModelChoice | null) => void;
  disabled?: boolean;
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
  const current = value ?? settings.preferences.translation;
  const engineNoteId = useId();
  const engines = machineTranslation ? settings.machineTranslationEngines : [];
  const groups: Array<{ key: string; label: string; items: ModelChoice[] }> = [
    {
      key: "managed",
      label: t(m.managedHeading),
      items: managedModels.map((item) => ({ ...item, source: "managed" as const })),
    },
    ...(engines.length > 0
      ? [
          {
            key: "machine-translation",
            label: t(m.machineTranslationHeading),
            items: engines.map((engine) => ({ ...engine, source: "managed" as const })),
          },
        ]
      : []),
    ...settings.connections.map(({ provider, maskedApiKeySuffix }) => ({
      key: provider,
      label:
        t(m.ownHeading, { provider: catalog[provider].label }) +
        (maskedApiKeySuffix ? " · " + maskedApiKeySuffix : ""),
      items: catalog[provider].models.map((id) => ({ id, provider, source: "byok" as const })),
    })),
  ];
  const options = groups.flatMap((group) => group.items);
  const name = formatModelName(current.id);
  const source = t(current.source === "byok" ? m.yourKey : m.managed);
  return (
    <>
      <Select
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
        <SelectTrigger
          leading={<ProviderLogo provider={current.provider} />}
          aria-label={[label, name, source].join(", ")}
          trailing={source}
          width="full"
          className="sm:w-74"
        >
          {name}
        </SelectTrigger>
        <SelectContent
          width="wide"
          align="end"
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
            <SelectItem
              value="inherit"
              label={t(m.inherit)}
              trailing={formatModelName(settings.preferences.translation.id)}
            >
              {t(m.inherit)}
            </SelectItem>
          )}
          {groups.map((group) => (
            <SelectGroup key={group.key}>
              <SelectLabel>{group.label}</SelectLabel>
              {group.items.map((item) => (
                <SelectItem
                  leading={<ProviderLogo provider={item.provider} />}
                  key={choiceKey(item)}
                  value={choiceKey(item)}
                  label={formatModelName(item.id)}
                  aria-describedby={isMachineTranslationChoice(item) ? engineNoteId : undefined}
                >
                  {formatModelName(item.id)}
                </SelectItem>
              ))}
              {group.key === "machine-translation" ? (
                <Box id={engineNoteId} paddingX="1.5u" paddingBottom="1u">
                  <Text size="xsmall" tone="subtle">
                    {engineNote(
                      t,
                      engines.map((engine) => engine.id),
                    )}
                  </Text>
                </Box>
              ) : null}
            </SelectGroup>
          ))}
        </SelectContent>
      </Select>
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
  projectId,
  estimateJobs,
  value,
  onChange,
  disabled,
}: {
  organizationSlug: string;
  projectId: string;
  /** The jobs about to be created, to estimate their cost when Lara translates them. */
  estimateJobs: MachineTranslationEstimateJob[];
  value: ModelChoice | null;
  onChange: (choice: ModelChoice | null) => void;
  disabled: boolean;
}) {
  const { formatMessage: t } = useIntl();
  const query = useModelSettings(organizationSlug);
  if (query.isLoading) return <Skeleton height={14} width="full" />;
  if (!query.data)
    return (
      <Row spacing="1u" alignY="center" textSize="small" textTone="subtle" width="auto">
        {t(m.unavailable)}
        <Button type="button" variant="ghost" onClick={() => void query.refetch()}>
          {t(m.retry)}
        </Button>
      </Row>
    );
  const settings = query.data;
  const current = value ?? settings.preferences.translation;
  const missing =
    value?.source === "byok" && !settings.connections.some((k) => k.provider === value.provider);
  return (
    <Box display="flex" flexDirection="column" spacing="1u" paddingX="0.75u">
      <Row spacing="1u" alignY="center" alignX="spaceBetween" collapseBelow="small">
        <Text tagName="span" size="small" weight="medium">
          {t(m.job)}
        </Text>
        <ModelPicker
          settings={settings}
          job
          organizationSlug={organizationSlug}
          label={t(m.job)}
          value={value}
          onChange={onChange}
          disabled={disabled}
        />
      </Row>
      <p className={missing ? "text-sm text-destructive" : "text-sm text-muted-foreground"}>
        {missing
          ? t(m.missing)
          : !value
            ? t(m.inherited)
            : t(value.source === "managed" ? m.override : m.ownOverride, {
                model: formatModelName(settings.preferences.translation.id),
                provider: choiceProviderLabel(value.provider),
              })}
      </p>
      {isMachineTranslationChoice(current) ? (
        <MachineTranslationEstimate
          organizationSlug={organizationSlug}
          projectId={projectId}
          engineId={current.id}
          jobs={estimateJobs}
          chosen={value !== null}
        />
      ) : null}
    </Box>
  );
}
