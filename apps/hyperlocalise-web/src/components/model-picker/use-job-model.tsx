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
import { Fragment } from "react";
import { useIntl } from "react-intl";

import { Badge } from "@/components/ui/badge";
import { LanguageList } from "@/components/ui/language";
import { Box } from "@/components/ui/layout/box";
import { Rows } from "@/components/ui/layout/rows";
import { Text } from "@/components/ui/typography";
import {
  choiceKey,
  isMachineTranslationChoice,
  type ModelChoice,
} from "@/lib/providers/shared/model-preferences";
import { groupLocalesByPreference } from "@/lib/translation/translation-model-choice";

import { engineNote } from "./engine-note";
import { JobModelProperty } from "./job-model-property";
import {
  MachineTranslationCost,
  type MachineTranslationEstimateJob,
} from "./machine-translation-estimate";
import { ModelName } from "./model-name";
import { modelMessages as m } from "./model-picker.messages";
import { useModelSettings } from "./use-model-settings";

const jobInput = (job: MachineTranslationEstimateJob) =>
  job.type === "file" ? job.fileInput : job.keysInput;

/** The jobs with only these languages, without the jobs that have none of them. */
function jobsForLocales(
  jobs: MachineTranslationEstimateJob[],
  locales: readonly string[],
): MachineTranslationEstimateJob[] {
  return jobs.flatMap((job): MachineTranslationEstimateJob[] => {
    const targetLocales = jobInput(job).targetLocales.filter((locale) => locales.includes(locale));
    if (targetLocales.length === 0) return [];
    return job.type === "file"
      ? [{ ...job, fileInput: { ...job.fileInput, targetLocales } }]
      : [{ ...job, keysInput: { ...job.keysInput, targetLocales } }];
  });
}

/**
 * Which model a new job runs on, in the parts of a dialog: `property` to choose it, `error` when its
 * key is gone, `note` for languages
 * with their own model and what a machine translation engine leaves out, and `cost` for the footer.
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
  const locales = [...new Set(jobs.flatMap((job) => jobInput(job).targetLocales))];
  const preferences = enabled ? settings?.preferences : undefined;
  // A model chosen for the job is used for all its languages. Without one, each language uses its own.
  const groups =
    enabled && value
      ? [{ model: value, locales }]
      : !preferences
        ? []
        : locales.length > 0
          ? groupLocalesByPreference(preferences, locales)
          : [{ model: preferences.translation, locales }];
  const ownGroups =
    value || !preferences
      ? []
      : groups.filter(({ model }) => choiceKey(model) !== choiceKey(preferences.translation));
  const engines = groups.flatMap(({ model, locales: engineLocales }) =>
    isMachineTranslationChoice(model) ? [{ engine: model, locales: engineLocales }] : [],
  );
  const engineNotes = new Set(
    // Lara and Lara Think share one note.
    [...new Set(engines.map(({ engine }) => engine.provider))].map((provider) =>
      engineNote(
        formatMessage,
        engines.map(({ engine }) => engine).filter((engine) => engine.provider === provider),
      ),
    ),
  );
  const costs = engines.flatMap(({ engine, locales: engineLocales }) => {
    const engineJobs = jobsForLocales(jobs, engineLocales);
    return engine.source === "managed" && engineJobs.length > 0
      ? [{ engineId: engine.id, jobs: engineJobs }]
      : [];
  });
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
    note:
      ownGroups.length > 0 || engineNotes.size > 0 ? (
        <Rows spacing="2u">
          {ownGroups.length > 0 ? (
            <Rows spacing="1u" role="group" aria-label={formatMessage(m.modelsByLanguage)}>
              <Text size="small" weight="medium">
                {formatMessage(m.modelsByLanguage)}
              </Text>
              <Box display="flex" flexWrap="wrap" spacing="1u">
                {ownGroups.map(({ model, locales: ownLocales }) => (
                  <Badge key={choiceKey(model)} variant="outline" weight="regular">
                    <Box tagName="span" display="inline-flex" alignY="center" spacing="1.5u">
                      <LanguageList locales={ownLocales} show="code" limit={4} />
                      <ModelName model={model} />
                    </Box>
                  </Badge>
                ))}
              </Box>
            </Rows>
          ) : null}
          {[...engineNotes].map((note) => (
            <Text key={note} size="small" tone="subtle">
              {note}
            </Text>
          ))}
        </Rows>
      ) : null,
    cost:
      costs.length > 0
        ? costs.map(({ engineId, jobs: engineJobs }, index) => (
            <Fragment key={engineId}>
              {index > 0 ? " + " : null}
              <MachineTranslationCost
                organizationSlug={organizationSlug}
                projectId={projectId}
                engineId={engineId}
                jobs={engineJobs}
              />
            </Fragment>
          ))
        : null,
  };
}
