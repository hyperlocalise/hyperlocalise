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
import { useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Skeleton } from "@/components/ui/skeleton";
import { Text } from "@/components/ui/typography";
import { formatModelName } from "@/lib/models/format-model-name";
import {
  choiceProviderLabel,
  isMachineTranslationChoice,
  type ModelChoice,
} from "@/lib/providers/shared/model-preferences";

import { engineNote } from "./engine-note";
import {
  MachineTranslationEstimate,
  type MachineTranslationEstimateJob,
} from "./machine-translation-estimate";
import { modelMessages as m } from "./model-picker.messages";
import { useModelSettings } from "./use-model-settings";
import { WorkspaceModelPicker } from "./workspace-model-picker";

/** Which model a new job runs on, with what it will cost when Lara translates it. */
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
    value?.source === "byok" &&
    ![...settings.connections, ...settings.engineConnections].some(
      (k) => k.provider === value.provider,
    );
  return (
    <Box display="flex" flexDirection="column" spacing="1u" paddingX="1u">
      <Row spacing="1u" alignY="center" alignX="spaceBetween" collapseBelow="small">
        <Text tagName="span" size="small" weight="medium">
          {t(m.job)}
        </Text>
        <WorkspaceModelPicker
          settings={settings}
          job
          organizationSlug={organizationSlug}
          label={t(m.job)}
          value={value}
          onChange={onChange}
          disabled={disabled}
        />
      </Row>
      <Text size="small" tone={missing ? "critical" : "subtle"}>
        {missing
          ? t(m.missing)
          : !value
            ? t(m.inherited)
            : t(value.source === "managed" ? m.override : m.ownOverride, {
                model: formatModelName(settings.preferences.translation.id),
                provider: choiceProviderLabel(value.provider),
              })}
      </Text>
      {!isMachineTranslationChoice(current) ? null : current.source === "byok" ? (
        <Text size="small" tone="subtle">
          {engineNote(t, [current])}
        </Text>
      ) : (
        <MachineTranslationEstimate
          organizationSlug={organizationSlug}
          projectId={projectId}
          engineId={current.id}
          jobs={estimateJobs}
          chosen={value !== null}
        />
      )}
    </Box>
  );
}
