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

import { Text } from "@/components/ui/typography";
import {
  isMachineTranslationChoice,
  type ModelChoice,
} from "@/lib/providers/shared/model-preferences";

import { engineNote } from "./engine-note";
import { JobModelProperty } from "./job-model-property";
import {
  MachineTranslationCost,
  type MachineTranslationEstimateJob,
} from "./machine-translation-estimate";
import { modelMessages as m } from "./model-picker.messages";
import { useModelSettings } from "./use-model-settings";

/**
 * Which model a new job runs on, in the parts of a dialog: `property` to choose it, `error` when its
 * key is gone, `note` for what a machine translation engine leaves out, and `cost` for the footer.
 */
export function useJobModel({
  organizationSlug,
  projectId,
  enabled,
  jobs,
  value,
  onChange,
  showCaret,
  disabled = false,
}: {
  organizationSlug: string;
  projectId: string;
  /** The agent does the job. People don't need a model. */
  enabled: boolean;
  /** The jobs about to be created, to estimate what they cost. */
  jobs: MachineTranslationEstimateJob[];
  /** Null for the workspace's translation default. */
  value: ModelChoice | null;
  onChange: (choice: ModelChoice | null) => void;
  /** `property` is a value in an `OptionRow`. */
  showCaret?: boolean;
  disabled?: boolean;
}) {
  const { formatMessage } = useIntl();
  const query = useModelSettings(organizationSlug, enabled);
  const settings = query.data;
  const used = enabled ? (value ?? settings?.preferences.translation ?? null) : null;
  const engine = used && isMachineTranslationChoice(used) ? used : null;
  const keyMissing =
    enabled &&
    value?.source === "byok" &&
    settings !== undefined &&
    ![...settings.connections, ...settings.engineConnections].some(
      ({ provider }) => provider === value.provider,
    );

  return {
    property: enabled ? (
      <JobModelProperty
        organizationSlug={organizationSlug}
        query={query}
        value={value}
        onChange={onChange}
        showCaret={showCaret}
        disabled={disabled}
      />
    ) : null,
    error: keyMissing ? formatMessage(m.missing) : undefined,
    note: engine ? (
      <Text size="small" tone="subtle">
        {engineNote(formatMessage, [engine])}
      </Text>
    ) : null,
    cost:
      engine?.source === "managed" && jobs.length > 0 ? (
        <MachineTranslationCost
          organizationSlug={organizationSlug}
          projectId={projectId}
          engineId={engine.id}
          jobs={jobs}
        />
      ) : null,
  };
}
